import "server-only";
import { cookies } from "next/headers";
import {
  db,
  type Absence,
  type Duty,
  type DutyItem,
  type DutyItemApproval,
  type HouseRule,
  type RuleApproval,
  type Member,
  type Payment,
  type Settings,
  type Task,
  type Template,
  type Violation,
} from "./db";
import {
  absentInPeriod,
  assignDuties,
  type Assignment,
  fineCents,
  periodIndexAt,
  scheduledSlots,
} from "./rules";
import { computeMood, type Mood, type MoodEvent } from "./mood";

export const COOKIE = "wg_token";

/** The logged-in member, identified by the personal link token in a cookie. */
export async function currentMember(): Promise<Member | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { data } = await db().from("members").select("*").eq("login_token", token).maybeSingle();
  return (data as Member) ?? null;
}

export type State = Awaited<ReturnType<typeof loadState>>;

/** Builds the per-period duty assignment, taking absences into account. */
function makePlanner(settings: Settings, members: Member[], duties: Duty[], absences: Absence[]) {
  const cache = new Map<number, Map<string, Assignment>>();
  function absentIds(p: number) {
    return new Set(absences.filter((a) => absentInPeriod(settings, a, p)).map((a) => a.member_id));
  }
  function assignment(p: number) {
    if (!cache.has(p)) cache.set(p, assignDuties(duties, members, p, absentIds(p)));
    return cache.get(p)!;
  }
  /** Who holds which duty in period p; undefined if the duty is dropped that period. */
  function dutyHolder(dutyKey: string, p: number): Member | undefined {
    if (p < 0 || members.length === 0) return undefined;
    return assignment(p).get(dutyKey)?.member ?? undefined;
  }
  /** Who does a template's scheduled tasks in period p; nobody if its duty is dropped. */
  function templateAssignee(t: Template, p: number): Member | undefined {
    return dutyHolder(t.duty_key, p);
  }
  return { assignment, absentIds, dutyHolder, templateAssignee };
}

/** Loads everything the pages need and makes sure all scheduled tasks up to now exist. */
export async function loadState() {
  const client = db();
  const now = new Date();

  const [settingsRes, membersRes, dutiesRes, templatesRes, absencesRes] = await Promise.all([
    client.from("settings").select("*").single(),
    client.from("members").select("*").order("sort_order"),
    client.from("duties").select("*").order("sort_order"),
    client.from("task_templates").select("*").order("sort_order"),
    client.from("absences").select("*").order("start_date"),
  ]);
  const settings = settingsRes.data as Settings;
  const members = (membersRes.data ?? []) as Member[];
  const duties = (dutiesRes.data ?? []) as Duty[];
  const templates = (templatesRes.data ?? []) as Template[];
  const absences = (absencesRes.data ?? []) as Absence[];

  // Before the start date the app shows period 1 as a preview: same layout, planned tasks, nothing to tick off.
  const realPeriod = periodIndexAt(settings, now);
  const preview = realPeriod < 0;
  const period = Math.max(realPeriod, 0);
  const planner = makePlanner(settings, members, duties, absences);
  await ensureScheduledTasks(settings, templates, realPeriod, planner.templateAssignee);

  const [tasksRes, paymentsRes, broadcastsRes, moodRes, rulesRes, violationsRes, approvalsRes, itemsRes, itemApprovalsRes] = await Promise.all([
    client.from("tasks").select("*").order("due_at"),
    client.from("payments").select("*").order("created_at", { ascending: false }),
    client
      .from("notifications")
      .select("*")
      .eq("kind", "kitchen_broadcast")
      .order("created_at", { ascending: false })
      .limit(3),
    client.from("mood_events").select("member_id, kind, created_at"),
    client.from("house_rules").select("*").order("sort_order").order("created_at"),
    client.from("violations").select("*").order("created_at", { ascending: false }),
    client.from("rule_approvals").select("*"),
    client.from("duty_items").select("*").order("created_at"),
    client.from("duty_item_approvals").select("*"),
  ]);
  const rules = (rulesRes.data ?? []) as HouseRule[];
  const violations = (violationsRes.data ?? []) as Violation[];
  const ruleById = new Map(rules.map((r) => [r.id, r]));
  // Who agreed to which proposed rule (member ids, proposer excluded)
  const approvals = new Map<string, string[]>();
  for (const a of (approvalsRes.data ?? []) as RuleApproval[]) {
    if (a.member_id === ruleById.get(a.rule_id)?.proposed_by) continue;
    approvals.set(a.rule_id, [...(approvals.get(a.rule_id) ?? []), a.member_id]);
  }
  const dutyItems = (itemsRes.data ?? []) as DutyItem[];
  const dutyItemById = new Map(dutyItems.map((i) => [i.id, i]));
  // Who agreed to which checklist proposal (member ids, proposer excluded)
  const itemApprovals = new Map<string, string[]>();
  for (const a of (itemApprovalsRes.data ?? []) as DutyItemApproval[]) {
    if (a.member_id === dutyItemById.get(a.item_id)?.proposed_by) continue;
    itemApprovals.set(a.item_id, [...(itemApprovals.get(a.item_id) ?? []), a.member_id]);
  }
  const tasks = preview
    ? plannedTasks(settings, templates, 0, planner.templateAssignee)
    : ((tasksRes.data ?? []) as Task[]);
  const payments = (paymentsRes.data ?? []) as Payment[];

  const templateByKey = new Map(templates.map((t) => [t.key, t]));
  const memberById = new Map(members.map((m) => [m.id, m]));

  /**
   * A scheduled task waits while the previous person still owes the same task from an
   * earlier period. Returns that earlier task, or undefined if the task is free.
   */
  function blockedBy(task: Task): Task | undefined {
    if (task.created_by !== null || task.done_at) return undefined;
    return tasks.find(
      (t) =>
        t.created_by === null &&
        !t.done_at &&
        t.template_key === task.template_key &&
        t.period_index < task.period_index &&
        t.assignee_id !== task.assignee_id,
    );
  }

  /** Current fine; nothing while a task is waiting for its predecessor. */
  function fine(task: Task): number {
    if (blockedBy(task)) return 0;
    return fineCents(task, templateByKey.get(task.template_key)!, now);
  }

  // The bot's mood towards each member (preview tasks don't count)
  const moodEvents = (moodRes.data ?? []) as MoodEvent[];
  const moods = new Map<string, Mood>(
    members.map((m) => [m.id, computeMood(m, preview ? [] : tasks, moodEvents, violations, (t) => !!blockedBy(t), now)]),
  );
  const mood = (memberId: string) => moods.get(memberId)!;

  // Penalty account per member: task fines plus released rule fines, minus all payments
  const accounts = members.map((m) => {
    const fined = tasks
      .filter((t) => t.assignee_id === m.id)
      .map((t) => ({ task: t, cents: fine(t) }))
      .filter((x) => x.cents > 0);
    const ruleFines = violations.filter((v) => v.status === "fined" && v.culprit_id === m.id && v.fine_cents > 0);
    const finesTotal = fined.reduce((s, x) => s + x.cents, 0) + ruleFines.reduce((s, v) => s + v.fine_cents, 0);
    const paid = payments.filter((p) => p.member_id === m.id).reduce((s, p) => s + p.amount_cents, 0);
    return { member: m, fined, ruleFines, finesTotal, paid, balance: finesTotal - paid };
  });

  return {
    now,
    settings,
    members,
    duties,
    templates,
    tasks,
    payments,
    absences,
    broadcasts: (broadcastsRes.data ?? []) as { id: string; payload: { from: string; text: string }; created_at: string }[],
    period,
    preview,
    templateByKey,
    memberById,
    dutyHolder: planner.dutyHolder,
    assignment: planner.assignment,
    absentIds: planner.absentIds,
    blockedBy,
    fine,
    accounts,
    mood,
    rules,
    ruleById,
    approvals,
    violations,
    dutyItems,
    dutyItemById,
    itemApprovals,
  };
}

/** Scheduled tasks of period p as they will be created, without saving them (for the preview). */
function plannedTasks(
  settings: Settings,
  templates: Template[],
  p: number,
  templateAssignee: (t: Template, p: number) => Member | undefined,
): Task[] {
  return templates.flatMap((t) => {
    const assignee = templateAssignee(t, p);
    if (!assignee) return [];
    return scheduledSlots(settings, t, p).map(
      ({ slot, due }) =>
        ({
          id: `preview-${t.key}-${slot}`,
          template_key: t.key,
          assignee_id: assignee.id,
          period_index: p,
          slot,
          due_at: due.toISOString(),
          created_at: new Date(0).toISOString(),
          created_by: null,
          note: null,
          done_at: null,
          done_by: null,
        }) satisfies Task,
    );
  });
}

async function ensureScheduledTasks(
  settings: Settings,
  templates: Template[],
  currentPeriod: number,
  templateAssignee: (t: Template, p: number) => Member | undefined,
) {
  if (currentPeriod < 0) return;
  const client = db();
  const { data: existing } = await client
    .from("tasks")
    .select("template_key, period_index, slot")
    .is("created_by", null);
  const have = new Set((existing ?? []).map((t) => `${t.template_key}|${t.period_index}|${t.slot}`));

  const rows = [];
  for (let p = 0; p <= currentPeriod; p++) {
    for (const t of templates) {
      const assignee = templateAssignee(t, p);
      if (!assignee) continue; // duty dropped this period
      for (const { slot, due } of scheduledSlots(settings, t, p)) {
        if (have.has(`${t.key}|${p}|${slot}`)) continue;
        rows.push({
          template_key: t.key,
          assignee_id: assignee.id,
          period_index: p,
          slot,
          due_at: due.toISOString(),
        });
      }
    }
  }
  if (rows.length > 0) {
    // A concurrent request may have inserted the same rows; the unique index then rejects ours, which is fine.
    await client.from("tasks").insert(rows);
  }
}

/** Lock reason for a duty hint button, or null if it can be sent. */
export function hintLockReason(state: State, templateKey: string): string | null {
  if (state.preview) return "Der Putzplan hat noch nicht begonnen";
  const related = state.tasks.filter((t) => t.template_key === templateKey);
  if (related.some((t) => !t.done_at)) return "Hinweis läuft schon";
  const lastDone = related
    .map((t) => new Date(t.done_at!).getTime())
    .sort((a, b) => b - a)[0];
  const lockMs = state.settings.hint_lock_hours * 3600 * 1000;
  if (lastDone && state.now.getTime() - lastDone < lockMs) {
    return `Gerade erst erledigt (Sperre ${state.settings.hint_lock_hours} h)`;
  }
  return null;
}

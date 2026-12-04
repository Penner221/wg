import "server-only";
import { cookies } from "next/headers";
import { db, type Duty, type Member, type Payment, type Settings, type Task, type Template } from "./db";
import { fineCents, memberIndexForDuty, periodIndexAt, scheduledSlots } from "./rules";

export const COOKIE = "wg_token";

/** The logged-in member, identified by the personal link token in a cookie. */
export async function currentMember(): Promise<Member | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { data } = await db().from("members").select("*").eq("login_token", token).maybeSingle();
  return (data as Member) ?? null;
}

export type State = Awaited<ReturnType<typeof loadState>>;

/** Loads everything the pages need and makes sure all scheduled tasks up to now exist. */
export async function loadState() {
  const client = db();
  const now = new Date();

  const [settingsRes, membersRes, dutiesRes, templatesRes] = await Promise.all([
    client.from("settings").select("*").single(),
    client.from("members").select("*").order("sort_order"),
    client.from("duties").select("*").order("sort_order"),
    client.from("task_templates").select("*").order("sort_order"),
  ]);
  const settings = settingsRes.data as Settings;
  const members = (membersRes.data ?? []) as Member[];
  const duties = (dutiesRes.data ?? []) as Duty[];
  const templates = (templatesRes.data ?? []) as Template[];

  const period = periodIndexAt(settings, now);
  await ensureScheduledTasks(settings, members, duties, templates, period);

  const [tasksRes, paymentsRes, broadcastsRes] = await Promise.all([
    client.from("tasks").select("*").order("due_at"),
    client.from("payments").select("*").order("created_at", { ascending: false }),
    client
      .from("notifications")
      .select("*")
      .eq("kind", "kitchen_broadcast")
      .order("created_at", { ascending: false })
      .limit(3),
  ]);
  const tasks = (tasksRes.data ?? []) as Task[];
  const payments = (paymentsRes.data ?? []) as Payment[];

  const templateByKey = new Map(templates.map((t) => [t.key, t]));
  const memberById = new Map(members.map((m) => [m.id, m]));

  /** Who holds which duty in period p. */
  function dutyHolder(dutyKey: string, p: number): Member | undefined {
    const duty = duties.find((d) => d.key === dutyKey);
    if (!duty || p < 0 || members.length === 0) return undefined;
    return members[memberIndexForDuty(duty.sort_order, p, members.length)];
  }

  function fine(task: Task): number {
    return fineCents(task, templateByKey.get(task.template_key)!, now);
  }

  // Penalty account per member: all fines minus all payments
  const accounts = members.map((m) => {
    const fined = tasks
      .filter((t) => t.assignee_id === m.id)
      .map((t) => ({ task: t, cents: fine(t) }))
      .filter((x) => x.cents > 0);
    const finesTotal = fined.reduce((s, x) => s + x.cents, 0);
    const paid = payments.filter((p) => p.member_id === m.id).reduce((s, p) => s + p.amount_cents, 0);
    return { member: m, fined, finesTotal, paid, balance: finesTotal - paid };
  });

  return {
    now,
    settings,
    members,
    duties,
    templates,
    tasks,
    payments,
    broadcasts: (broadcastsRes.data ?? []) as { id: string; payload: { from: string; text: string }; created_at: string }[],
    period,
    templateByKey,
    memberById,
    dutyHolder,
    fine,
    accounts,
  };
}

async function ensureScheduledTasks(
  settings: Settings,
  members: Member[],
  duties: Duty[],
  templates: Template[],
  currentPeriod: number,
) {
  if (currentPeriod < 0 || members.length === 0) return;
  const client = db();
  const { data: existing } = await client
    .from("tasks")
    .select("template_key, period_index, slot")
    .is("created_by", null);
  const have = new Set((existing ?? []).map((t) => `${t.template_key}|${t.period_index}|${t.slot}`));

  const rows = [];
  for (let p = 0; p <= currentPeriod; p++) {
    for (const t of templates) {
      const duty = duties.find((d) => d.key === t.duty_key)!;
      const assignee = members[memberIndexForDuty(duty.sort_order, p, members.length)];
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
  if (state.period < 0) return "Der Putzplan hat noch nicht begonnen";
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

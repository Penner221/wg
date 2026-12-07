"use server";

// House rules and reported violations: anyone reports, the WG works out who it was,
// then the reporter or the admin releases the fine. The fined person may object; the admin decides.
import { revalidatePath } from "next/cache";
import { db, type Member, type Violation } from "@/lib/db";
import { currentMember, loadState } from "@/lib/data";
import { euro } from "@/lib/rules";
import { APPROVALS_NEEDED, canApprove, canApproveItem, canObject, canReport, canSettle, SUPPORT_NEEDED } from "@/lib/violations";

async function requireMember(): Promise<Member> {
  const me = await currentMember();
  if (!me) throw new Error("Nicht eingeloggt");
  return me;
}

async function requireAdmin(): Promise<Member> {
  const me = await requireMember();
  if (!me.is_admin) throw new Error("Nur für Admins");
  return me;
}

async function notify(kind: string, payload: Record<string, unknown>) {
  await db().from("notifications").insert({ kind, payload });
}

const text = (formData: FormData, key: string, max: number) =>
  String(formData.get(key) ?? "").trim().slice(0, max) || null;

function cents(formData: FormData, key: string): number {
  const value = Math.round(parseFloat(String(formData.get(key) ?? "0").replace(",", ".")) * 100);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function refresh() {
  revalidatePath("/", "layout");
}

async function loadViolation(id: string): Promise<Violation> {
  const { data } = await db().from("violations").select("*").eq("id", id).single();
  if (!data) throw new Error("Meldung nicht gefunden");
  return data as Violation;
}

// --- Rules: anyone proposes, others agree, then the rule is in force ---

export async function proposeRule(formData: FormData) {
  const me = await requireMember();
  const title = text(formData, "title", 120);
  if (!title) return;
  const fine = cents(formData, "fine");
  const reporters = formData.get("reporters") === "kueche" ? "kueche" : "all";
  const { count } = await db().from("house_rules").select("id", { count: "exact", head: true });
  await db().from("house_rules").insert({
    title,
    description: text(formData, "description", 600),
    fine_cents: fine,
    reporters,
    sort_order: count ?? 0,
    status: "proposed",
    active: false,
    proposed_by: me.id,
  });
  await notify("rule_proposed", { from: me.name, title, fine: euro(fine), needed: SUPPORT_NEEDED });
  refresh();
}

export async function approveRule(formData: FormData) {
  const me = await requireMember();
  const s = await loadState();
  const rule = s.ruleById.get(String(formData.get("ruleId")));
  if (!rule || !canApprove(s, rule, me)) return;
  await db().from("rule_approvals").upsert({ rule_id: rule.id, member_id: me.id }, { ignoreDuplicates: true });

  const approvers = [...(s.approvals.get(rule.id) ?? []), me.id];
  if (approvers.length >= APPROVALS_NEEDED) {
    const { data } = await db()
      .from("house_rules")
      .update({ status: "active", active: true })
      .eq("id", rule.id)
      .eq("status", "proposed")
      .select("id");
    if (data?.length) {
      await notify("rule_activated", {
        title: rule.title,
        fine: euro(rule.fine_cents),
        from: s.memberById.get(rule.proposed_by ?? "")?.name,
        approvers: approvers.map((id) => s.memberById.get(id)?.name).filter(Boolean),
      });
    }
  }
  refresh();
}

/** Only the proposer can take back a rule that isn't in force yet; nobody else can block it. */
export async function withdrawRule(formData: FormData) {
  const me = await requireMember();
  const s = await loadState();
  const rule = s.ruleById.get(String(formData.get("ruleId")));
  if (!rule || rule.status !== "proposed") return;
  if (rule.proposed_by !== me.id) throw new Error("Nur wer vorgeschlagen hat");
  await db().from("house_rules").update({ status: "rejected" }).eq("id", rule.id);
  await notify("rule_rejected", { title: rule.title, by: me.name, own: true });
  refresh();
}

export async function updateRule(formData: FormData) {
  await requireAdmin();
  const title = text(formData, "title", 120);
  if (!title) return;
  await db()
    .from("house_rules")
    .update({
      title,
      description: text(formData, "description", 600),
      fine_cents: cents(formData, "fine"),
      reporters: formData.get("reporters") === "kueche" ? "kueche" : "all",
      active: formData.get("active") === "on",
    })
    .eq("id", String(formData.get("ruleId")));
  refresh();
}

// --- Duty checklists: anyone proposes a point (or striking one), it passes with SUPPORT_NEEDED supporters ---

export async function proposeItem(formData: FormData) {
  const me = await requireMember();
  const s = await loadState();
  const duty = s.duties.find((d) => d.key === String(formData.get("dutyKey")));
  const itemText = text(formData, "text", 200);
  if (!duty || !itemText || itemText.length < 2) return;
  await db().from("duty_items").insert({ duty_key: duty.key, text: itemText, kind: "add", proposed_by: me.id });
  await notify("item_proposed", { from: me.name, duty: duty.name, dutyKey: duty.key, text: itemText, needed: SUPPORT_NEEDED });
  refresh();
}

export async function proposeRemoval(formData: FormData) {
  const me = await requireMember();
  const s = await loadState();
  const target = s.dutyItemById.get(String(formData.get("itemId")));
  if (!target || target.kind !== "add" || target.status !== "accepted" || target.removed_at) return;
  // One open strike per point is enough; everyone else can agree to it
  if (s.dutyItems.some((i) => i.kind === "remove" && i.target_id === target.id && i.status === "proposed")) return;
  await db()
    .from("duty_items")
    .insert({ duty_key: target.duty_key, text: target.text, kind: "remove", target_id: target.id, proposed_by: me.id });
  const duty = s.duties.find((d) => d.key === target.duty_key);
  await notify("item_proposed", {
    from: me.name,
    duty: duty?.name,
    dutyKey: target.duty_key,
    text: target.text,
    remove: true,
    needed: SUPPORT_NEEDED,
  });
  refresh();
}

export async function approveItem(formData: FormData) {
  const me = await requireMember();
  const s = await loadState();
  const item = s.dutyItemById.get(String(formData.get("itemId")));
  if (!item || !canApproveItem(s, item, me)) return;
  await db().from("duty_item_approvals").upsert({ item_id: item.id, member_id: me.id }, { ignoreDuplicates: true });

  const approvers = [...(s.itemApprovals.get(item.id) ?? []), me.id];
  if (approvers.length >= APPROVALS_NEEDED) {
    const now = new Date().toISOString();
    const { data } = await db()
      .from("duty_items")
      .update({ status: "accepted", accepted_at: now })
      .eq("id", item.id)
      .eq("status", "proposed")
      .select("id");
    if (data?.length) {
      if (item.kind === "remove" && item.target_id) {
        await db().from("duty_items").update({ removed_at: now }).eq("id", item.target_id).is("removed_at", null);
      }
      await notify("item_accepted", {
        duty: s.duties.find((d) => d.key === item.duty_key)?.name,
        text: item.text,
        remove: item.kind === "remove",
        supporters: [item.proposed_by, ...approvers].map((id) => s.memberById.get(id ?? "")?.name).filter(Boolean),
      });
    }
  }
  refresh();
}

/** Only the proposer can take back a checklist proposal. */
export async function withdrawItem(formData: FormData) {
  const me = await requireMember();
  const s = await loadState();
  const item = s.dutyItemById.get(String(formData.get("itemId")));
  if (!item || item.status !== "proposed" || item.proposed_by !== me.id) return;
  await db().from("duty_items").update({ status: "withdrawn" }).eq("id", item.id).eq("status", "proposed");
  await notify("item_withdrawn", {
    by: me.name,
    duty: s.duties.find((d) => d.key === item.duty_key)?.name,
    text: item.text,
    remove: item.kind === "remove",
  });
  refresh();
}

// --- Violations ---

export async function reportViolation(formData: FormData) {
  const me = await requireMember();
  const s = await loadState();
  const rule = s.ruleById.get(String(formData.get("ruleId")));
  if (!rule || !canReport(s, rule, me)) throw new Error("Diese Regel kannst du nicht melden");
  const suspect = s.memberById.get(String(formData.get("suspectId")));
  const note = text(formData, "note", 200);

  const { data } = await db()
    .from("violations")
    .insert({
      rule_id: rule.id,
      reported_by: me.id,
      suspect_id: suspect?.id ?? null,
      note,
      fine_cents: rule.fine_cents,
      source: "app",
    })
    .select("id")
    .single();
  await notify("violation_reported", {
    id: data?.id,
    rule: rule.title,
    fine: euro(rule.fine_cents),
    from: me.name,
    suspect: suspect?.name ?? null,
    note,
  });
  refresh();
}

export async function releaseViolation(formData: FormData) {
  const me = await requireMember();
  const v = await loadViolation(String(formData.get("violationId")));
  if (!canSettle(v, me)) throw new Error("Nur wer gemeldet hat oder der Admin");
  const s = await loadState();
  const culprit = s.memberById.get(String(formData.get("culpritId")));
  if (!culprit) throw new Error("Bitte auswählen, wer es war");

  await db()
    .from("violations")
    .update({ status: "fined", culprit_id: culprit.id, fined_at: new Date().toISOString(), decided_by: me.id })
    .eq("id", v.id)
    .eq("status", "open");
  await notify("violation_fined", {
    rule: s.ruleById.get(v.rule_id)?.title,
    culprit: culprit.name,
    fine: euro(v.fine_cents),
    by: me.name,
    roast_level: s.mood(culprit.id).reminderTone,
  });
  refresh();
}

export async function dropViolation(formData: FormData) {
  const me = await requireMember();
  const v = await loadViolation(String(formData.get("violationId")));
  if (!canSettle(v, me)) throw new Error("Nur wer gemeldet hat oder der Admin");
  await db().from("violations").update({ status: "dropped", decided_by: me.id }).eq("id", v.id).eq("status", "open");
  const s = await loadState();
  await notify("violation_dropped", { rule: s.ruleById.get(v.rule_id)?.title, by: me.name });
  refresh();
}

export async function objectViolation(formData: FormData) {
  const me = await requireMember();
  const v = await loadViolation(String(formData.get("violationId")));
  const s = await loadState();
  if (!canObject(s, v, me)) throw new Error("Einspruch nicht mehr möglich");
  const objection = text(formData, "objection", 300);
  await db().from("violations").update({ status: "disputed", objection }).eq("id", v.id).eq("status", "fined");
  await notify("violation_disputed", { rule: s.ruleById.get(v.rule_id)?.title, culprit: me.name, objection });
  refresh();
}

export async function decideObjection(formData: FormData) {
  const me = await requireAdmin();
  const v = await loadViolation(String(formData.get("violationId")));
  if (v.status !== "disputed") return;
  const keep = formData.get("decision") === "keep";
  await db()
    .from("violations")
    .update({ status: keep ? "fined" : "dropped", decided_by: me.id })
    .eq("id", v.id);
  const s = await loadState();
  await notify("violation_decided", {
    rule: s.ruleById.get(v.rule_id)?.title,
    culprit: s.memberById.get(v.culprit_id ?? "")?.name,
    fine: euro(v.fine_cents),
    keep,
  });
  refresh();
}

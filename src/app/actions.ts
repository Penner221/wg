"use server";

import { revalidatePath } from "next/cache";
import { db, type Member, type Task } from "@/lib/db";
import { currentMember, hintLockReason, loadState } from "@/lib/data";
import { euro } from "@/lib/rules";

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

/** Writes a message to the outbox; the WhatsApp bot (phase 2) sends it. */
async function notify(kind: string, payload: Record<string, unknown>) {
  await db().from("notifications").insert({ kind, payload });
}

function refreshAll() {
  revalidatePath("/", "layout");
}

export async function completeTask(formData: FormData) {
  const me = await requireMember();
  const id = String(formData.get("taskId"));
  const client = db();
  const { data } = await client.from("tasks").select("*").eq("id", id).single();
  const task = data as Task;
  if (!task || task.done_at) return;
  if (task.assignee_id !== me.id && !me.is_admin) throw new Error("Nicht deine Aufgabe");
  if ((await loadState()).blockedBy(task)) throw new Error("Vorgänger muss die Aufgabe erst nachholen");

  await client.from("tasks").update({ done_at: new Date().toISOString(), done_by: me.id }).eq("id", id);

  const state = await loadState();
  const done = state.tasks.find((t) => t.id === id)!;
  const template = state.templateByKey.get(done.template_key)!;
  const assignee = state.memberById.get(done.assignee_id);
  await notify("task_done", {
    member: assignee?.name,
    task: template.name,
    fine: state.fine(done) > 0 ? euro(state.fine(done)) : null,
    scheduled: done.created_by === null,
    roast_level: assignee ? state.mood(assignee.id).reminderTone : undefined,
  });
  refreshAll();
}

const DUTY_HINTS: Record<string, string> = {
  muell_hint: "muell",
  pfand_hint: "pfand",
  kueche_hint: "kueche",
};

export async function sendDutyHint(formData: FormData) {
  const me = await requireMember();
  const templateKey = String(formData.get("templateKey"));
  const dutyKey = DUTY_HINTS[templateKey];
  if (!dutyKey) throw new Error("Unbekannter Hinweis");

  const state = await loadState();
  if (hintLockReason(state, templateKey)) return;
  const holder = state.dutyHolder(dutyKey, state.period)!;
  const template = state.templateByKey.get(templateKey)!;
  const due = new Date(state.now.getTime() + (template.hint_hours ?? 24) * 3600 * 1000);
  const note = String(formData.get("note") ?? "").trim().slice(0, 200) || null;

  await db().from("tasks").insert({
    template_key: templateKey,
    assignee_id: holder.id,
    period_index: state.period,
    due_at: due.toISOString(),
    created_by: me.id,
    note,
  });
  await notify("hint", {
    to: holder.name,
    from: me.name,
    task: template.name,
    note,
    due: due.toISOString(),
    roast_level: state.mood(holder.id).reminderTone,
  });
  refreshAll();
}

/** Kitchen person: targeted hint to one member (can be fined) or a broadcast to all (no fine). */
export async function sendKitchenHint(formData: FormData) {
  const me = await requireMember();
  const state = await loadState();
  if (state.preview) throw new Error("Der Putzplan hat noch nicht begonnen");
  if (state.dutyHolder("kueche", state.period)?.id !== me.id) throw new Error("Nur die Küchenperson");

  const target = String(formData.get("target"));
  const note = String(formData.get("note") ?? "").trim() || null;

  if (target === "all") {
    await notify("kitchen_broadcast", { from: me.name, text: note ?? "Räumt euren Kram in der Küche weg!" });
  } else {
    const member = state.memberById.get(target);
    if (!member || member.id === me.id) throw new Error("Ungültige Person");
    const template = state.templateByKey.get("kueche_target")!;
    const due = new Date(state.now.getTime() + (template.hint_hours ?? 24) * 3600 * 1000);
    await db().from("tasks").insert({
      template_key: "kueche_target",
      assignee_id: member.id,
      period_index: state.period,
      due_at: due.toISOString(),
      created_by: me.id,
      note,
    });
    await notify("hint", {
      to: member.name,
      from: me.name,
      task: template.name,
      note,
      due: due.toISOString(),
      roast_level: state.mood(member.id).reminderTone,
    });
  }
  refreshAll();
}

export async function recordPayment(formData: FormData) {
  const me = await requireAdmin();
  const memberId = String(formData.get("memberId"));
  const amount = Math.round(parseFloat(String(formData.get("amount")).replace(",", ".")) * 100);
  if (!memberId || !Number.isFinite(amount) || amount <= 0) return;
  await db().from("payments").insert({ member_id: memberId, amount_cents: amount, created_by: me.id });
  refreshAll();
}

/** Stores numbers as international digits: 0151..., +49 151... and 0049151... all become 49151...; empty = none. */
function normalizePhone(value: FormDataEntryValue | null): string | null {
  let phone = String(value ?? "").replace(/\D/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  else if (phone.startsWith("0")) phone = "49" + phone.slice(1);
  return phone.length >= 8 ? phone : null;
}

/** Everyone sets their own name and (optional) WhatsApp number, so the bot knows who is writing. */
export async function updateProfile(formData: FormData) {
  const me = await requireMember();
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 30) throw new Error("Name muss 2 bis 30 Zeichen haben");
  const client = db();
  const { data: others } = await client.from("members").select("id, name").neq("id", me.id);
  if ((others ?? []).some((o) => o.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("Den Namen hat schon jemand");
  }
  const phone = normalizePhone(formData.get("phone"));
  await client.from("members").update({ name, phone }).eq("id", me.id);
  refreshAll();
}

export async function updateMembers(formData: FormData) {
  await requireAdmin();
  const client = db();
  const { data } = await client.from("members").select("id");
  for (const { id } of data ?? []) {
    const name = String(formData.get(`name_${id}`) ?? "").trim();
    // "auto" lets the mood decide; a number pins a fixed tone
    const roastRaw = String(formData.get(`roast_${id}`) ?? "");
    const roast = Number(roastRaw);
    const update: Record<string, unknown> = {};
    if (name) update.name = name;
    if (roastRaw === "auto") update.tone_auto = true;
    else if (roastRaw !== "" && [0, 1, 2, 3].includes(roast)) {
      update.tone_auto = false;
      update.roast_level = roast;
    }
    if (formData.has(`phone_${id}`)) update.phone = normalizePhone(formData.get(`phone_${id}`));
    if (Object.keys(update).length) await client.from("members").update(update).eq("id", id);
  }
  refreshAll();
}

export async function updateStartDate(formData: FormData) {
  await requireAdmin();
  const date = String(formData.get("startDate"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  if (new Date(`${date}T12:00:00Z`).getUTCDay() !== 1) throw new Error("Startdatum muss ein Montag sein");
  const client = db();
  // Changing the start re-plans the whole rotation (meant for before go-live)
  await client.from("settings").update({ start_date: date }).eq("id", 1);
  await client.from("tasks").delete().is("created_by", null);
  refreshAll();
}

/**
 * Absences change who has which duty. Scheduled tasks that are not yet due are
 * deleted so they get re-created for the new assignment; anything already due stays.
 */
async function replanOpenTasks() {
  const state = await loadState();
  await db()
    .from("tasks")
    .delete()
    .is("created_by", null)
    .is("done_at", null)
    .gte("period_index", state.period)
    .gt("due_at", state.now.toISOString());
}

export async function addAbsence(formData: FormData) {
  const me = await requireMember();
  const memberId = me.is_admin ? String(formData.get("memberId") || me.id) : me.id;
  const start = String(formData.get("startDate"));
  const end = String(formData.get("endDate"));
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(start) || !iso.test(end) || end < start) throw new Error("Ungültiger Zeitraum");
  await db().from("absences").insert({ member_id: memberId, start_date: start, end_date: end, created_by: me.id });
  await replanOpenTasks();
  refreshAll();
}

export async function deleteAbsence(formData: FormData) {
  const me = await requireMember();
  const id = String(formData.get("absenceId"));
  const { data } = await db().from("absences").select("member_id").eq("id", id).single();
  if (!data) return;
  if (data.member_id !== me.id && !me.is_admin) throw new Error("Nicht deine Abwesenheit");
  await db().from("absences").delete().eq("id", id);
  await replanOpenTasks();
  refreshAll();
}

/**
 * Adds what the WG needs to buy: any ticked quick picks plus free text. With "remember",
 * the free text also becomes a quick pick for next time. Things already on the list aren't added twice.
 */
export async function addShoppingItem(formData: FormData) {
  const me = await requireMember();
  const client = db();
  const text = String(formData.get("text") ?? "").trim().slice(0, 100);
  const picks = formData.getAll("preset").map((x) => String(x).trim().slice(0, 100));
  const wanted = [...new Set([...picks, text].filter(Boolean))];
  if (wanted.length === 0) return;

  const { data: open } = await client.from("shopping_items").select("text").is("done_at", null);
  const have = new Set((open ?? []).map((x) => x.text.toLowerCase()));
  const rows = wanted.filter((x) => !have.has(x.toLowerCase())).map((x) => ({ text: x, added_by: me.id, source: "app" }));
  if (rows.length) await client.from("shopping_items").insert(rows);

  if (text && formData.get("remember") === "on") {
    const { count } = await client.from("shopping_presets").select("id", { count: "exact", head: true });
    await client
      .from("shopping_presets")
      .upsert({ text: text.slice(0, 60), sort_order: count ?? 0 }, { onConflict: "text", ignoreDuplicates: true });
  }
  refreshAll();
}

/** Removes a quick pick from the shopping sheet. */
export async function removeShoppingPreset(formData: FormData) {
  await requireMember();
  await db().from("shopping_presets").delete().eq("id", String(formData.get("presetId")));
  refreshAll();
}

/** Marks an item as bought, which removes it from the list. Anyone may do this. */
export async function markShoppingBought(formData: FormData) {
  const me = await requireMember();
  const id = String(formData.get("itemId"));
  await db().from("shopping_items").update({ done_at: new Date().toISOString(), done_by: me.id }).eq("id", id).is("done_at", null);
  refreshAll();
}

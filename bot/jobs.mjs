// Decides what the bot should post: queued app events (outbox) and deadline reminders.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { rudeLine } from "./voice.mjs";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const APP_URL = process.env.APP_URL ?? "https://wg-putzplan-lucid-6138.vercel.app";
const STATE_FILE = new URL("./state.json", import.meta.url);
const HOUR = 3600 * 1000;

const euro = (cents) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
const when = (iso) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/** Remembers which reminders were already sent, so restarts don't repeat them. */
function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { sent: {} };
  }
}
function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state));
}

/** No messages between 23:00 and 08:00 Berlin time; they wait until morning. */
export function quietHours(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= 23 || hour < 8;
}

/** Messages for app events that the web app wrote to the notifications table. */
export async function outboxMessages() {
  const { data, error } = await db
    .from("notifications")
    .select("*")
    .is("sent_at", null)
    .order("created_at")
    .limit(10);
  if (error) throw error;
  const out = [];
  for (const n of data) {
    const p = n.payload;
    let text = null;
    if (n.kind === "hint") {
      const line = await rudeLine(
        `${p.from} hat ${p.to} darauf hingewiesen: "${p.task}"${p.note ? ` (Notiz: ${p.note})` : ""}. Fordere ${p.to} auf, das sofort zu erledigen.`,
        p.roast_level,
        `${p.to}, ${p.from} sagt: ${p.task}. Mach hin.`,
      );
      text = `${line}\n➡️ ${p.task}${p.note ? ` („${p.note}“)` : ""} · bis ${when(p.due)}`;
    } else if (n.kind === "task_done" && p.fine) {
      // Only late completions get a comment; on-time ones would spam the group.
      const line = await rudeLine(
        `${p.member} hat "${p.task}" endlich erledigt, aber zu spät. Kommentiere das spöttisch.`,
        2,
        `${p.member} hat ${p.task} endlich gemacht. Zu spät.`,
      );
      text = `${line}\n💸 Strafe: ${p.fine}`;
    } else if (n.kind === "announcement") {
      // Posted word for word, e.g. a welcome message from the admin
      text = p.text;
    } else if (n.kind === "kitchen_broadcast") {
      text = `📢 Küchendienst (${p.from}): ${p.text}`;
    }
    out.push({ text, done: () => db.from("notifications").update({ sent_at: new Date().toISOString() }).eq("id", n.id) });
  }
  return out;
}

/** Reminders 24 h before a scheduled deadline and one notice when it is missed. */
export async function reminderMessages() {
  // Opening the app's tick endpoint makes sure the tasks of a new period exist.
  await fetch(`${APP_URL}/api/tick`).catch((e) => console.error("tick failed:", e.message));

  const [{ data: tasks }, { data: members }, { data: templates }] = await Promise.all([
    db.from("tasks").select("*").is("done_at", null),
    db.from("members").select("*"),
    db.from("task_templates").select("*"),
  ]);
  const member = new Map(members.map((m) => [m.id, m]));
  const template = new Map(templates.map((t) => [t.key, t]));
  const state = loadState();
  const now = Date.now();
  const out = [];

  for (const t of tasks ?? []) {
    const due = new Date(t.due_at).getTime();
    const who = member.get(t.assignee_id);
    const tpl = template.get(t.template_key);
    if (!who || !tpl) continue;
    // Same rule as the app: a task waits while the previous person still owes it from an earlier period.
    const blocked = (tasks ?? []).some(
      (o) =>
        t.created_by === null &&
        o.created_by === null &&
        o.template_key === t.template_key &&
        o.period_index < t.period_index &&
        o.assignee_id !== t.assignee_id,
    );
    if (blocked) continue;

    let key = null;
    let text = null;
    // Hints already got a message when they were sent, so only scheduled tasks get the 24 h reminder.
    if (t.created_by === null && due > now && due - now < 24 * HOUR) {
      key = `soon:${t.id}`;
      if (state.sent[key]) continue;
      const line = await rudeLine(
        `${who.name} muss "${tpl.name}" noch erledigen, die Frist läuft in weniger als 24 Stunden ab. Erinnere ${who.name}.`,
        who.roast_level,
        `${who.name}, ${tpl.name} ist noch offen.`,
      );
      text = `${line}\n⏰ ${tpl.name} · bis ${when(t.due_at)} · sonst ${euro(tpl.base_fine_cents)}`;
    } else if (due <= now && now - due < 7 * 24 * HOUR) {
      key = `late:${t.id}`;
      if (state.sent[key]) continue;
      const line = await rudeLine(
        `${who.name} hat die Frist für "${tpl.name}" verpasst. Jetzt kostet es Strafe und muss trotzdem gemacht werden.`,
        who.roast_level,
        `${who.name} hat ${tpl.name} verpennt.`,
      );
      text = `${line}\n💸 ${tpl.name} überfällig · ${euro(tpl.base_fine_cents)}, jeden weiteren Tag +${euro(tpl.daily_fine_cents)} (max. ${euro(tpl.max_fine_cents)})`;
    }
    if (key) {
      out.push({
        text,
        done: async () => {
          state.sent[key] = now;
          saveState(state);
        },
      });
    }
  }
  return out;
}

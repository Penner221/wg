// Decides what the bot should post: queued app events (outbox) and deadline reminders.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { moods } from "./mood.mjs";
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
    let document = null;
    if (n.kind === "hint") {
      const line = await rudeLine(
        `${p.from} hat ${p.to} darauf hingewiesen: "${p.task}"${p.note ? ` (Notiz: ${p.note})` : ""}. Fordere ${p.to} auf, das sofort zu erledigen.`,
        p.roast_level,
        `${p.to}, ${p.from} sagt: ${p.task}. Mach hin.`,
      );
      text = `${line}\n➡️ ${p.task}${p.note ? ` („${p.note}“)` : ""} · bis ${when(p.due)}`;
    } else if (n.kind === "task_done" && !p.fine && p.scheduled && p.roast_level === 3) {
      // Praise for on-time work, only for people set to "freundlich" (otherwise every tick would spam the group)
      const line = await rudeLine(
        `${p.member} hat "${p.task}" pünktlich erledigt. Lob ${p.member} dafür.`,
        3,
        `Stark, ${p.member}, ${p.task} ist erledigt.`,
      );
      text = `${line}
✅ ${p.task}`;
    } else if (n.kind === "task_done" && p.fine) {
      // Late completions get a comment; on-time ones stay quiet unless the person is set to "freundlich".
      const line = await rudeLine(
        p.roast_level === 3
          ? `${p.member} hat "${p.task}" erledigt, aber zu spät. Sag das freundlich, aber ehrlich.`
          : `${p.member} hat "${p.task}" endlich erledigt, aber zu spät. Kommentiere das spöttisch.`,
        p.roast_level ?? 2,
        `${p.member} hat ${p.task} endlich gemacht. Zu spät.`,
      );
      text = `${line}\n💸 Strafe: ${p.fine}`;
    } else if (n.kind === "announcement") {
      // Posted word for word, e.g. a welcome message from the admin
      text = p.text;
      // Optional attachment from the bot's files/ folder, e.g. a PDF guide
      if (p.file) document = { file: p.file, fileName: p.fileName ?? p.file };
    } else if (n.kind === "kitchen_broadcast") {
      text = `📢 Küchendienst (${p.from}): ${p.text}`;
    } else if (n.kind === "rule_proposed") {
      text =
        `📜 Neuer Regelvorschlag von ${p.from}: „${p.title}“ (Strafe ${p.fine})\n` +
        `Gilt, sobald ${p.needed} Leute dafür sind (${p.from} zählt mit). Abstimmen in der App: ${APP_URL}/regeln`;
    } else if (n.kind === "rule_activated") {
      text = `✅ Neue WG-Regel gilt ab jetzt: „${p.title}“ (Strafe ${p.fine}). Vorgeschlagen von ${p.from}, zugestimmt: ${p.approvers.join(", ")}.`;
    } else if (n.kind === "rule_rejected") {
      text = p.own ? `📜 ${p.by} hat den Regelvorschlag „${p.title}“ zurückgezogen.` : `📜 Regelvorschlag „${p.title}“ wurde abgelehnt (${p.by}).`;
    } else if (n.kind === "item_proposed") {
      text =
        `🧽 ${p.from} schlägt für ${p.duty} vor: ${p.remove ? `„${p.text}“ streichen` : `„${p.text}“ gehört dazu`}\n` +
        `Gilt, sobald ${p.needed} Leute dafür sind (${p.from} zählt mit). Abstimmen in der App: ${APP_URL}/dienst/${p.dutyKey}`;
    } else if (n.kind === "item_accepted") {
      text = p.remove
        ? `🧽 ${p.duty}: „${p.text}“ ist gestrichen. Dafür: ${p.supporters.join(", ")}.`
        : `🧽 ${p.duty}: „${p.text}“ gehört ab jetzt dazu. Dafür: ${p.supporters.join(", ")}.`;
    } else if (n.kind === "item_withdrawn") {
      text = `🧽 ${p.by} hat den Vorschlag für ${p.duty} zurückgezogen: ${p.remove ? `„${p.text}“ streichen` : `„${p.text}“`}.`;
    } else if (n.kind === "violation_reported") {
      text = await violationReportText(p);
    } else if (n.kind === "violation_fined") {
      const line = await rudeLine(
        `${p.culprit} bekommt eine Strafe, weil gegen die WG-Regel "${p.rule}" verstoßen wurde. Kommentiere das kurz.`,
        p.roast_level,
        `${p.culprit}, das kostet.`,
      );
      text = `${line}\n💸 ${p.culprit}: ${p.fine} für „${p.rule}“ (freigegeben von ${p.by}). Einspruch geht 48 h lang in der App.`;
    } else if (n.kind === "violation_dropped") {
      text = `✅ Meldung „${p.rule}“ wurde verworfen (${p.by}).`;
    } else if (n.kind === "violation_disputed") {
      text = `⚖️ ${p.culprit} legt Einspruch ein gegen „${p.rule}“${p.objection ? `: „${p.objection}“` : ""}. Der WG-Boss entscheidet.`;
    } else if (n.kind === "violation_decided") {
      text = p.keep
        ? `⚖️ Entschieden: Die Strafe für ${p.culprit} bleibt (${p.fine} für „${p.rule}“).`
        : `⚖️ Entschieden: Die Strafe für ${p.culprit} wegen „${p.rule}“ ist aufgehoben.`;
    }
    out.push({ text, document, done: () => db.from("notifications").update({ sent_at: new Date().toISOString() }).eq("id", n.id) });
  }
  return out;
}

/** Group message for a new rule violation report (from the app or from WhatsApp). */
export async function violationReportText(p, line = null) {
  line ??= await rudeLine(
    `${p.from} meldet einen Verstoß gegen die WG-Regel "${p.rule}"${p.suspect ? `, Verdacht: ${p.suspect}` : ", wer es war, ist noch unklar"}. ` +
      "Fordere die WG auf zu klären, wer es war. Beschuldige niemanden selbst.",
    1,
    "Regelverstoß! Wer war's?",
  );
  return [
    line,
    `🚨 Meldung von ${p.from}: ${p.rule} (${p.fine})`,
    p.suspect ? `Verdacht: ${p.suspect}` : null,
    p.note ? `„${p.note}“` : null,
    `Klärt, wer es war. Dann gibt ${p.from} die Strafe in der App frei: ${APP_URL}/regeln`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Start-of-period message: an AI one-liner plus the fixed duty list. */
export async function periodAnnouncement(tick) {
  const day = (iso) =>
    new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit" }).format(
      new Date(iso),
    );
  const deadline = (iso) => day(new Date(new Date(iso).getTime() - 1).toISOString()); // due 00:00 = end of the day before
  const first = tick.period === 0;
  const line = await rudeLine(
    first
      ? "Der Putzplan startet heute zum allerersten Mal. Begrüß die WG und mach klar, dass ab jetzt geputzt wird."
      : `Periode ${tick.period + 1} startet heute, die Dienste wechseln. Sag der WG, dass es weitergeht.`,
    1,
    first ? "Moin, der Putzplan startet heute. Ab jetzt wird geputzt." : `Neue Periode, neue Dienste.`,
  );
  const lines = tick.duties.map((d) => {
    if (!d.member) return `• ${d.name}: entfällt`;
    const cover = d.coversFor ? ` (für ${d.coversFor})` : "";
    const dues = d.tasks.length
      ? ` · bis ${[...new Set(d.tasks.map((t) => t.due).sort().map(deadline))].join(" und ")}`
      : " · bei Bedarf";
    return `• ${d.name}: ${d.member}${cover}${dues}`;
  });
  return `${line}\n\n📋 Periode ${tick.period + 1} (${day(tick.start)} – ${deadline(tick.end)})\n${lines.join("\n")}\n\n${APP_URL}`;
}

/** The weekly public list of people the bot is fed up with; null when it isn't time or nobody is on it. */
export async function pilloryMessage(mood, state, now = Date.now(), force = false) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  const key = `pillory:${parts.year}-${parts.month}-${parts.day}`;
  if (!force && (parts.weekday !== "Sun" || Number(parts.hour) < 18 || state.sent[key])) return null;
  const names = [...mood.values()].filter((m) => m.pillory);
  if (names.length === 0) {
    if (!force) { state.sent[key] = now; saveState(state); }
    return null;
  }
  const line = await rudeLine(
    `Es ist Sonntag, Zeit für die wöchentliche Schandliste der WG. Darauf stehen: ${names.map((m) => m.name).join(", ")}. ` +
      "Kündige die Liste an und mach klar, dass du von diesen Leuten richtig genervt bist.",
    2,
    "Sonntag, Zeit für die Schandliste. Ihr wisst, was ihr getan habt.",
  );
  const rows = names.map((m) => {
    const facts = [
      m.overdue.length ? `offen: ${m.overdue.join(", ")}` : null,
      m.balance ? `Strafkonto ${m.balance}` : null,
      m.insultedRecently ? "pöbelt im Chat" : null,
    ].filter(Boolean);
    return `• ${m.name}${facts.length ? ` – ${facts.join(" · ")}` : ""}`;
  });
  return {
    text: `🏴 Schandliste der Woche\n${line}\n\n${rows.join("\n")}`,
    done: async () => {
      state.sent[key] = now;
      saveState(state);
    },
  };
}

/** Reminders 24 h before a scheduled deadline and one notice when it is missed. */
export async function reminderMessages() {
  // Opening the app's tick endpoint makes sure the tasks of a new period exist.
  const tick = await fetch(`${APP_URL}/api/tick`)
    .then((r) => r.json())
    .catch((e) => console.error("tick failed:", e.message));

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
  // The bot's current mood towards each person (falls back to the stored tone if the app is unreachable)
  const mood = await moods({ fresh: true });
  const toneFor = (m) => mood.get(m.id)?.reminderTone ?? m.roast_level;
  const whyFor = (m) => mood.get(m.id)?.reason ?? "";

  // Once per period: who has which duty now, with deadlines. Runs on the first job after 8:00 on the start day.
  if (tick && !tick.preview && tick.duties && !state.sent[`period:${tick.period}`]) {
    const key = `period:${tick.period}`;
    out.push({ text: await periodAnnouncement(tick), done: async () => { state.sent[key] = now; saveState(state); } });
  }

  // Weekly "Schandliste": Sundays from 18:00, once per week, everyone whose mood score is at the top.
  const pillory = await pilloryMessage(mood, state, now);
  if (pillory) out.push(pillory);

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
        toneFor(who),
        `${who.name}, ${tpl.name} ist noch offen.`,
        whyFor(who),
      );
      text = `${line}\n⏰ ${tpl.name} · bis ${when(t.due_at)} · sonst ${euro(tpl.base_fine_cents)}`;
    } else if (due <= now && now - due < 7 * 24 * HOUR) {
      key = `late:${t.id}`;
      if (state.sent[key]) continue;
      const line = await rudeLine(
        `${who.name} hat die Frist für "${tpl.name}" verpasst. Jetzt kostet es Strafe und muss trotzdem gemacht werden.`,
        toneFor(who),
        `${who.name} hat ${tpl.name} verpennt.`,
        whyFor(who),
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

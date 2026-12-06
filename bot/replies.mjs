// Answers group members who reply to the bot or mention it.
// Claude gets a plain-text summary of the plan, so questions like "who has the bathroom?" get true answers.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { moods, recordChatMood } from "./mood.mjs";
import { replyLine } from "./voice.mjs";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const APP_URL = process.env.APP_URL ?? "https://wg-putzplan-lucid-6138.vercel.app";
const DAY = 24 * 3600 * 1000;

// Limits so a chat game can't run up the API bill.
const PER_PERSON_GAP = 10 * 1000;
const MAX_PER_DAY = 60;
const lastReply = new Map();
const PLAN_WORDS =
  /putz|dienst|bad|küche|kueche|müll|muell|pfand|flur|frist|straf|plan|app\b|abhak|erledigt|dran\b|zuständig|periode|abwesen|urlaub|hinweis|kasse|link|login|anmeld|eingeloggt|aufgabe|regel|geschirr|wegräum|wegraeum|aufräum|aufraeum|sauber|dreck|einkauf|kaufen|fehlt|alle\b|leer\b|liste/i;
let today = { date: "", count: 0 };

const berlinDate = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d);
const when = (iso) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
const dayLabel = (d) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit" }).format(d);
const digits = (s) => (s ?? "").replace(/\D/g, "");

// Free-text house rules the admin writes (what exactly belongs to each duty etc.); read fresh so edits apply without a restart.
const RULES_FILE = new URL("./wg-regeln.md", import.meta.url);
function wgRules() {
  try {
    return fs.readFileSync(RULES_FILE, "utf8").trim();
  } catch {
    return "";
  }
}

/** Milliseconds until this sender may get the next reply (0 = now), or null when the daily budget is used up. */
export function replyDelay(senderKey, now = Date.now()) {
  const date = berlinDate(new Date(now));
  if (today.date !== date) today = { date, count: 0 };
  if (today.count >= MAX_PER_DAY) return null;
  return Math.max(0, (lastReply.get(senderKey) ?? 0) + PER_PERSON_GAP - now);
}

/** Counts a reply against the budgets. */
export function markReplied(senderKey, now = Date.now()) {
  lastReply.set(senderKey, now);
  today.count++;
}

/** Plain-text facts about the current state of the plan. */
async function planFacts(now = new Date()) {
  const [{ data: settings }, { data: members }, { data: duties }, { data: templates }, { data: tasks }] =
    await Promise.all([
      db.from("settings").select("*").single(),
      db.from("members").select("*").order("sort_order"),
      db.from("duties").select("*").order("sort_order"),
      db.from("task_templates").select("*"),
      db.from("tasks").select("*").is("done_at", null).order("due_at"),
    ]);
  const name = new Map(members.map((m) => [m.id, m.name]));
  const tpl = new Map(templates.map((t) => [t.key, t]));
  const [y, m, d] = settings.start_date.split("-").map(Number);
  const [ty, tm, td] = berlinDate(now).split("-").map(Number);
  const daysSinceStart = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / DAY);
  const p = Math.floor(daysSinceStart / settings.period_days);
  const shownPeriod = Math.max(p, 0);
  const start = new Date(Date.UTC(y, m - 1, d, 12) + shownPeriod * settings.period_days * DAY);
  const end = new Date(start.getTime() + (settings.period_days - 1) * DAY);

  const lines = [`Heute: ${dayLabel(now)}. Mitglieder: ${members.map((x) => x.name).join(", ")}.`];
  lines.push(
    p < 0
      ? `Der Putzplan startet erst am ${dayLabel(start)}. Erste Periode: ${dayLabel(start)} bis ${dayLabel(end)}.`
      : `Aktuelle Periode ${p + 1}: ${dayLabel(start)} bis ${dayLabel(end)}.`,
  );

  // Who holds which duty: actual tasks of the period if they exist (they include absences), else the base rotation.
  const holders = duties.map((duty) => {
    const task = (tasks ?? []).find(
      (t) => t.created_by === null && t.period_index === shownPeriod && tpl.get(t.template_key)?.duty_key === duty.key,
    );
    const n = members.length;
    const base = members[(((duty.sort_order - shownPeriod) % n) + n) % n];
    return `${duty.name}: ${task ? name.get(task.assignee_id) : (base?.name ?? "niemand")}`;
  });
  lines.push(`Dienste ${p < 0 ? "in der ersten Periode" : "diese Periode"}: ${holders.join("; ")}.`);

  // What each duty consists of, as set up in the app
  const KIND = { period: "einmal pro Periode", week: "jede Woche", hint: "nur auf Hinweis, 24 h Frist" };
  lines.push("Aufgaben pro Dienst (mit Strafe bei verpasster Frist):");
  for (const duty of duties) {
    const items = templates
      .filter((t) => t.duty_key === duty.key)
      .map((t) => `${t.name} (${KIND[t.kind] ?? t.kind}, ${(t.base_fine_cents / 100).toFixed(2).replace(".", ",")} €)`);
    if (items.length) lines.push(`- ${duty.name}: ${items.join("; ")}`);
  }
  // Shopping list: the Pfand person also does the WG shopping
  const { data: shopping } = await db.from("shopping_items").select("text").is("done_at", null).order("created_at");
  const pfand = duties.find((x) => x.key === "pfand");
  const buyer = pfand ? holders[duties.indexOf(pfand)].split(": ")[1] : null;
  lines.push(
    `Einkaufsliste (einkaufen muss ${buyer ?? "die Pfand-Person"}, wer Pfand/Altglas hat, macht auch den WG-Einkauf): ` +
      (shopping?.length ? shopping.map((x) => x.text).join(", ") : "leer") +
      ". Abhaken als gekauft geht in der App.",
  );

  const rules = wgRules();
  if (rules) lines.push(`WG-Regeln und Details zu den Diensten:\n${rules}`);

  const open = (tasks ?? []).filter((t) => p >= 0 && (t.period_index <= p || t.created_by !== null));
  if (open.length === 0) lines.push("Offene Aufgaben: keine.");
  else {
    lines.push("Offene Aufgaben:");
    for (const t of open.slice(0, 20)) {
      const late = new Date(t.due_at) < now ? " (überfällig, kostet Strafe)" : "";
      lines.push(`- ${tpl.get(t.template_key)?.name ?? t.template_key}: ${name.get(t.assignee_id)}, bis ${when(t.due_at)}${late}`);
    }
  }
  lines.push(`Abhaken, Hinweise, Abwesenheiten und Strafkonto gibt es nur in der App: ${APP_URL}`);
  const admins = members.filter((x) => x.is_admin).map((x) => x.name);
  lines.push(
    `Anmelden geht nur über einen persönlichen Link, den jede Person privat vom Admin (${admins.join(", ") || "Admin"}) bekommt. ` +
      "Der Bot verschickt keine Links und postet sie nie in die Gruppe, sonst könnte sich jeder als jemand anderes anmelden.",
  );
  return { text: lines.join("\n"), members };
}

/** Builds the bot's answer to one incoming group message. */
// Short memory per person, so friendliness can build up over a few messages. Lost on restart, which is fine.
const HISTORY_TURNS = 8;
const HISTORY_TTL = 3 * 3600 * 1000;
const histories = new Map();

function recall(key, now = Date.now()) {
  const h = (histories.get(key) ?? []).filter((e) => now - e.at < HISTORY_TTL);
  histories.set(key, h);
  return h;
}

// Markers Claude puts at the start of a reply: forward to the boss, and how the message treated the bot
const TAGS = /^\s*((?:\[(?:WEITERLEITEN|BELEIDIGT|NETT|EINKAUF:[^\]]*)\]\s*)+)/;

/** Puts things from an [EINKAUF: a; b] tag on the shopping list, skipping what is already there. */
async function addToShoppingList(tags, memberId) {
  const wanted = [...tags.matchAll(/\[EINKAUF:([^\]]*)\]/g)]
    .flatMap((m) => m[1].split(/[;,]/))
    .map((x) => x.trim().slice(0, 100))
    .filter(Boolean);
  if (wanted.length === 0) return;
  const { data: open } = await db.from("shopping_items").select("text").is("done_at", null);
  const have = new Set((open ?? []).map((x) => x.text.toLowerCase()));
  const rows = [...new Set(wanted)]
    .filter((x) => !have.has(x.toLowerCase()))
    .map((text) => ({ text, added_by: memberId ?? null, source: "whatsapp" }));
  if (rows.length === 0) return;
  const { error } = await db.from("shopping_items").insert(rows);
  if (error) console.error("Shopping list insert failed:", error.message);
  else console.log("Shopping list +", rows.map((r) => r.text).join(", "));
}

/**
 * Answers one message. Returns null when nobody should be answered (private chat from a non-member),
 * otherwise { reply, forward }: forward lists admin numbers (digits) that should get the message as a suggestion.
 */
export async function answer({ senderKey, senderNumber, pushName, text, quoted, image = null, privateChat = false }) {
  const { text: facts, members } = await planFacts();
  const num = digits(senderNumber);
  const member = num ? members.find((x) => x.phone && digits(x.phone).endsWith(num.slice(-10))) : undefined;
  if (privateChat && !member) return null; // only flatmates may chat with the bot privately
  const sender = member?.name ?? pushName ?? "Jemand";

  const mood = member ? (await moods()).get(member.id) : undefined;
  let reply = await compose({ senderKey, sender, member, mood, facts, text, quoted, image });
  const tags = reply.match(TAGS)?.[1] ?? "";
  reply = reply.replace(TAGS, "").trim();
  const wantsForward = tags.includes("WEITERLEITEN");
  await addToShoppingList(tags, member?.id);
  // Insults and friendliness change the bot's mood towards this person (once per day each)
  if (member && tags.includes("BELEIDIGT")) await recordChatMood(member.id, "insult");
  else if (member && tags.includes("NETT")) await recordChatMood(member.id, "nice");
  const h = recall(senderKey);
  h.push({ from: "them", text: text || "(Bild)", at: Date.now() }, { from: "bot", text: reply, at: Date.now() });
  histories.set(senderKey, h.slice(-HISTORY_TURNS));

  // Suggestions go to the admin(s) privately, unless the admin wrote it themselves.
  const forward = wantsForward && text
    ? members.filter((x) => x.is_admin && x.phone && x.id !== member?.id).map((x) => digits(x.phone))
    : [];
  return { reply, forward, sender };
}

async function compose({ senderKey, sender, member, mood, facts, text, quoted, image }) {
  // Plan facts only for plan questions; otherwise the model drags every chat back to cleaning.
  const aboutPlan = PLAN_WORDS.test(text);
  return replyLine(
    {
      sender,
      text,
      quoted: aboutPlan ? quoted : null,
      facts: aboutPlan ? facts : null,
      // Unknown senders (no number in the app) get a neutral tone
      roastLevel: mood?.chatTone ?? member?.roast_level ?? 0,
      moodReason: mood?.reason ?? "",
      image,
      history: recall(senderKey),
    },
    `${sender}, ich hab grad echt keinen Nerv für dich.`,
  );
}

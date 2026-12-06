// Answers group members who reply to the bot or mention it.
// Claude gets a plain-text summary of the plan, so questions like "who has the bathroom?" get true answers.
import { createClient } from "@supabase/supabase-js";
import { violationReportText } from "./jobs.mjs";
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
  /putz|dienst|bad|küche|kueche|müll|muell|pfand|flur|frist|straf|plan|app\b|abhak|erledigt|dran\b|zuständig|periode|abwesen|urlaub|hinweis|kasse|link|login|anmeld|eingeloggt|aufgabe|regel|geschirr|wegräum|wegraeum|aufräum|aufraeum|sauber|dreck|einkauf|kaufen|fehlt|alle\b|leer\b|liste|meld|verstoß|verstoss|krümel|kruemel|oberfläche|oberflaeche|schweinerei|sauerei/i;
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

const euro = (cents) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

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
  const holderIds = new Map();
  const holders = duties.map((duty) => {
    const task = (tasks ?? []).find(
      (t) => t.created_by === null && t.period_index === shownPeriod && tpl.get(t.template_key)?.duty_key === duty.key,
    );
    const n = members.length;
    const base = members[(((duty.sort_order - shownPeriod) % n) + n) % n];
    holderIds.set(duty.key, task ? task.assignee_id : base?.id);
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
    `Einkaufsliste (einkaufen muss ${buyer ?? "wer den Dienst Pfand & Einkauf hat"}, das gehört zum Dienst Pfand & Einkauf): ` +
      (shopping?.length ? shopping.map((x) => x.text).join(", ") : "leer") +
      ". Abhaken als gekauft geht in der App.",
  );

  lines.push(
    `Neue Regeln kann jede Person in der App unter ${APP_URL}/regeln vorschlagen; sie gelten, sobald eine andere Person zustimmt.`,
  );
  // House rules with fixed fines, agreed by the WG in the app. Numbered so a report can name one.
  const { data: rules } = await db.from("house_rules").select("*").eq("active", true).order("sort_order").order("created_at");
  if (rules?.length) {
    lines.push(
      "WG-Regeln (Verstoß = feste Strafe; wird gemeldet, die WG klärt in der Gruppe wer es war, dann gibt die meldende Person die Strafe in der App frei):",
    );
    rules.forEach((r, i) =>
      lines.push(
        `Regel ${i + 1}: ${r.title} (${euro(r.fine_cents)}; melden darf ${r.reporters === "kueche" ? "nur der Küchendienst" : "jeder"})` +
          (r.description ? ` – ${r.description}` : ""),
      ),
    );
  }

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
  return { text: lines.join("\n"), members, rules: rules ?? [], kitchenId: holderIds.get("kueche") };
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
const TAGS = /^\s*((?:\[(?:WEITERLEITEN|BELEIDIGT|NETT|EINKAUF:[^\]]*|MELDUNG:[^\]]*)\]\s*)+)/;

/**
 * Turns a [MELDUNG: <rule number> | <name or ?>] tag into a reported violation, like the app's "Verstoß melden".
 * Returns the fixed group text to append to the reply, or a short reason why it couldn't be reported.
 */
async function reportFromChat(tags, { member, members, rules, kitchenId, text, line }) {
  const m = tags.match(/\[MELDUNG:\s*(\d+)\s*(?:\|\s*([^\]]*))?\]/);
  if (!m) return null;
  const rule = rules[Number(m[1]) - 1];
  if (!rule) return null;
  if (!member) return { text: null, extra: "(Melden geht nur, wenn deine Nummer in der App eingetragen ist.)" };
  if (rule.reporters === "kueche" && !member.is_admin && member.id !== kitchenId) {
    return { text: null, extra: "(Diese Regel darf nur der Küchendienst melden.)" };
  }
  const who = (m[2] ?? "").trim().toLowerCase();
  const suspect =
    who && who !== "?"
      ? members.find((x) => x.id !== member.id && x.name.toLowerCase().split(/[\s(]+/)[0] === who.split(/\s+/)[0])
      : undefined;
  const note = (text ?? "").replace(/@\S+/g, "").trim().slice(0, 200) || null;
  const { error } = await db.from("violations").insert({
    rule_id: rule.id,
    reported_by: member.id,
    suspect_id: suspect?.id ?? null,
    note,
    fine_cents: rule.fine_cents,
    source: "whatsapp",
  });
  if (error) {
    console.error("Violation insert failed:", error.message);
    return null;
  }
  console.log(`Violation reported by ${member.name}: ${rule.title}`);
  const full = await violationReportText(
    { from: member.name, rule: rule.title, fine: euro(rule.fine_cents), suspect: suspect?.name ?? null, note: null },
    line,
  );
  return { text: full, extra: null };
}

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
  const { text: facts, members, rules, kitchenId } = await planFacts();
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
  const report = await reportFromChat(tags, { member, members, rules, kitchenId, text, line: reply });
  if (report?.text) reply = report.text;
  else if (report?.extra) reply = `${reply}\n${report.extra}`;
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

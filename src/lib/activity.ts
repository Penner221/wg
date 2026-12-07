// "Neu in der WG": a feed of what happened lately, built from data the app already stores.
import type { State } from "./data";
import { euro } from "./rules";
import type { ShoppingItem } from "./shopping";

export type Activity = {
  id: string;
  at: string;
  kind: "done" | "hint" | "cart" | "violation" | "rule";
  actor: string | null; // shown in bold before the text
  text: string;
  sub?: string;
  action?: { label: string; href: string };
};

export function buildActivity(s: State, shopping: ShoppingItem[], limit = 30): Activity[] {
  const name = (id: string | null) => (id ? (s.memberById.get(id)?.name ?? "Jemand") : "Jemand");
  const items: Activity[] = [];

  for (const t of s.tasks) {
    if (t.id.startsWith("preview-")) continue;
    const tpl = s.templateByKey.get(t.template_key);
    if (!tpl) continue;
    if (t.done_at) {
      const late = new Date(t.done_at) > new Date(t.due_at);
      items.push({
        id: `done-${t.id}`,
        at: t.done_at,
        kind: "done",
        actor: name(t.done_by ?? t.assignee_id),
        text: `hat „${tpl.name}“ erledigt`,
        sub: late ? "zu spät" : "pünktlich",
      });
    }
    if (t.created_by) {
      items.push({
        id: `hint-${t.id}`,
        at: t.created_at,
        kind: "hint",
        actor: name(t.created_by),
        text: `an ${name(t.assignee_id)}: ${tpl.name}`,
        sub: t.note ? `„${t.note}“` : "Hinweis, 24 h Zeit",
      });
    }
  }

  // Kitchen person's reminders to everyone (no fine)
  for (const b of s.broadcasts) {
    items.push({ id: `kitchen-${b.id}`, at: b.created_at, kind: "hint", actor: b.payload.from, text: "an alle: Küche aufräumen", sub: `„${b.payload.text}“` });
  }

  for (const i of shopping) {
    items.push({
      id: `cart-${i.id}`,
      at: i.created_at,
      kind: "cart",
      actor: name(i.added_by),
      text: `hat ${i.text} auf die Einkaufsliste gesetzt`,
      sub: i.source === "whatsapp" ? "per WhatsApp" : undefined,
    });
    if (i.done_at) {
      items.push({ id: `bought-${i.id}`, at: i.done_at, kind: "cart", actor: name(i.done_by), text: `hat ${i.text} gekauft` });
    }
  }

  for (const v of s.violations) {
    const rule = s.ruleById.get(v.rule_id)?.title ?? "Regel";
    const pending = v.status === "open" || v.status === "disputed";
    items.push({
      id: `violation-${v.id}`,
      at: v.created_at,
      kind: "violation",
      actor: null,
      text: `Meldung: ${rule}`,
      sub:
        v.status === "open"
          ? `von ${name(v.reported_by)} · wer war's?`
          : v.status === "disputed"
            ? `Einspruch von ${name(v.culprit_id)}`
            : v.status === "fined"
              ? `${name(v.culprit_id)} zahlt ${euro(v.fine_cents)}`
              : "verworfen",
      action: pending ? { label: "Klären", href: "/regeln" } : undefined,
    });
  }

  for (const r of s.rules) {
    if (r.status === "rejected") continue;
    items.push({
      id: `rule-${r.id}`,
      at: r.created_at,
      kind: "rule",
      actor: null,
      text: r.status === "proposed" ? `Regelvorschlag: ${r.title}` : `Regel gilt: ${r.title}`,
      sub: r.proposed_by ? `von ${name(r.proposed_by)}` : undefined,
      action: r.status === "proposed" ? { label: "Ansehen", href: "/regeln" } : undefined,
    });
  }

  // Checklist points: open proposals (with a link to vote) and points that passed
  for (const i of s.dutyItems) {
    if (i.status === "withdrawn") continue;
    const duty = s.duties.find((d) => d.key === i.duty_key)?.name ?? "Dienst";
    const what = i.kind === "remove" ? `„${i.text}“ streichen` : `„${i.text}“`;
    items.push({
      id: `item-${i.id}`,
      at: i.accepted_at ?? i.created_at,
      kind: "rule",
      actor: null,
      text: i.status === "proposed" ? `Vorschlag ${duty}: ${what}` : i.kind === "remove" ? `${duty}: „${i.text}“ gestrichen` : `${duty}: „${i.text}“ gehört jetzt dazu`,
      sub: i.proposed_by ? `von ${name(i.proposed_by)}` : undefined,
      action: i.status === "proposed" ? { label: "Ansehen", href: `/dienst/${i.duty_key}` } : undefined,
    });
  }

  // Open things to settle first, then newest first
  return items
    .filter((a) => new Date(a.at) <= s.now)
    .sort((a, b) => Number(!!b.action) - Number(!!a.action) || b.at.localeCompare(a.at))
    .slice(0, limit);
}

/** "vor 5 Min.", "vor 3 Std.", "gestern", "Mo., 07.12." */
export function ago(iso: string, now: Date): string {
  const ms = now.getTime() - new Date(iso).getTime();
  const min = Math.round(ms / 60000);
  if (min < 1) return "gerade eben";
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d);
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);
  if (day(new Date(iso)) === day(yesterday)) return "gestern";
  return new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit" }).format(
    new Date(iso),
  );
}

/** "noch 13 Tage", "noch 5 Std.", "überfällig seit 2 Tagen" */
export function timeLeft(dueIso: string, now: Date): { text: string; late: boolean } {
  const ms = new Date(dueIso).getTime() - now.getTime();
  const abs = Math.abs(ms);
  const days = Math.floor(abs / (24 * 3600 * 1000));
  const hours = Math.max(1, Math.round(abs / 3600000));
  const span = days >= 1 ? `${days} ${days === 1 ? "Tag" : "Tagen"}` : `${hours} Std.`;
  if (ms < 0) return { text: `überfällig seit ${span}`, late: true };
  return { text: days >= 1 ? `noch ${days} ${days === 1 ? "Tag" : "Tage"}` : `noch ${hours} Std.`, late: false };
}

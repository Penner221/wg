// Pure rule logic: periods, rotation and fines. No database access here.
import { TZDate } from "@date-fns/tz";
import { addDays, differenceInCalendarDays } from "date-fns";
import type { Absence, Duty, Member, Settings, Task, Template } from "./db";

export const TZ = "Europe/Berlin";
const DAY_MS = 24 * 60 * 60 * 1000;

function startOfFirstPeriod(settings: Settings): TZDate {
  const [y, m, d] = settings.start_date.split("-").map(Number);
  return new TZDate(y, m - 1, d, 0, 0, 0, TZ);
}

/** Start (Monday 00:00 Berlin time) of period p. */
export function periodStart(settings: Settings, p: number): Date {
  return addDays(startOfFirstPeriod(settings), p * settings.period_days);
}

/** Index of the period containing `now`; negative before the start date. */
export function periodIndexAt(settings: Settings, now: Date): number {
  const days = differenceInCalendarDays(new TZDate(now, TZ), startOfFirstPeriod(settings));
  return Math.floor(days / settings.period_days);
}

/** Rotation: member at position i has duty (i + p) mod n in period p. */
export function memberIndexForDuty(dutyIndex: number, p: number, n: number): number {
  return (((dutyIndex - p) % n) + n) % n;
}

/** Deadlines of the scheduled tasks of one template in period p. */
export function scheduledSlots(settings: Settings, t: Template, p: number) {
  const end = periodStart(settings, p + 1);
  if (t.kind === "period") return [{ slot: 0, due: end }];
  if (t.kind === "week") {
    return [
      { slot: 0, due: addDays(periodStart(settings, p), 7) },
      { slot: 1, due: end },
    ];
  }
  return [];
}

/** Fine in cents: base after the deadline, plus daily for every further started day, capped. */
export function fineCents(task: Task, t: Template, now: Date): number {
  if (t.base_fine_cents <= 0) return 0;
  const end = task.done_at ? new Date(task.done_at) : now;
  const late = end.getTime() - new Date(task.due_at).getTime();
  if (late <= 0) return 0;
  const days = Math.ceil(late / DAY_MS);
  return Math.min(t.base_fine_cents + (days - 1) * t.daily_fine_cents, t.max_fine_cents);
}

export function euro(cents: number): string {
  return (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

export function formatDate(d: Date | string, withTime = false): string {
  return new Date(d).toLocaleString("de-DE", {
    timeZone: TZ,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/** Deadlines at 00:00 are shown as "24:00" of the previous day, as in the rules. */
export function formatDeadline(d: Date | string): string {
  const date = new TZDate(new Date(d), TZ);
  if (date.getHours() === 0 && date.getMinutes() === 0) {
    return `${formatDate(addDays(date, -1))} 24:00`;
  }
  return formatDate(date, true);
}

export function daysAgo(d: string, now: Date): string {
  const days = Math.floor((now.getTime() - new Date(d).getTime()) / DAY_MS);
  if (days <= 0) return "heute";
  if (days === 1) return "gestern";
  return `vor ${days} Tagen`;
}

/** Duties dropped first when people are away, least important first. */
export const DROP_ORDER = ["flur", "pfand", "muell", "bad", "kueche"];
/** Days of absence within a period from which the member has no duty in that period. */
export const ABSENCE_MIN_DAYS = 7;

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
};

/** True if an absence covers at least ABSENCE_MIN_DAYS days of period p. */
export function absentInPeriod(settings: Settings, absence: Absence, p: number): boolean {
  const first = dayNumber(settings.start_date) + p * settings.period_days;
  const last = first + settings.period_days - 1;
  const overlap = Math.min(dayNumber(absence.end_date), last) - Math.max(dayNumber(absence.start_date), first) + 1;
  return overlap >= ABSENCE_MIN_DAYS;
}

export type Assignment = { member: Member | null; coversFor: Member | null };

/**
 * Who does which duty in period p. Without absences this is the plain rotation.
 * For every absent member the least important duty is dropped, and whoever would
 * have had a dropped duty takes over the absent member's duty instead.
 */
export function assignDuties(duties: Duty[], members: Member[], p: number, absentIds: Set<string>) {
  const result = new Map<string, Assignment>();
  const base = new Map(
    duties.map((d) => [d.key, members[memberIndexForDuty(d.sort_order, p, members.length)] ?? null]),
  );
  for (const [key, member] of base) result.set(key, { member, coversFor: null });

  const absentCount = [...base.values()].filter((m) => m && absentIds.has(m.id)).length;
  if (absentCount === 0) return result;

  const dropped = DROP_ORDER.filter((k) => base.has(k)).slice(0, absentCount);
  const freed = dropped.map((k) => base.get(k)).filter((m): m is Member => !!m && !absentIds.has(m.id));
  const needCover = [...DROP_ORDER]
    .reverse()
    .filter((k) => !dropped.includes(k) && base.get(k) && absentIds.has(base.get(k)!.id));

  for (const k of dropped) result.set(k, { member: null, coversFor: null });
  needCover.forEach((k, i) => result.set(k, { member: freed[i] ?? null, coversFor: base.get(k)! }));
  return result;
}

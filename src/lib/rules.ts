// Pure rule logic: periods, rotation and fines. No database access here.
import { TZDate } from "@date-fns/tz";
import { addDays, differenceInCalendarDays } from "date-fns";
import type { Settings, Task, Template } from "./db";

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

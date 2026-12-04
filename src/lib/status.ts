import type { State } from "./data";
import type { Task } from "./db";
import { euro, formatDeadline } from "./rules";

export type Tone = "done" | "open" | "late" | "idle";

/** Tasks that belong to a duty and its current holder: this period's scheduled ones plus open hints. */
export function dutyTasks(s: State, dutyKey: string) {
  const holder = s.dutyHolder(dutyKey, s.period);
  const ofDuty = s.tasks.filter((t) => s.templateByKey.get(t.template_key)?.duty_key === dutyKey);
  const scheduled = ofDuty.filter((t) => t.created_by === null && t.period_index === s.period);
  const hints = ofDuty.filter((t) => t.created_by !== null && !t.done_at && t.assignee_id === holder?.id);
  return { holder, scheduled, hints, all: ofDuty };
}

export const isOverdue = (s: State, t: Task) => !t.done_at && new Date(t.due_at) < s.now;

/** One-line status of a duty for the dashboard tile. */
export function dutyStatus(s: State, dutyKey: string): { tone: Tone; text: string } {
  const { scheduled, hints } = dutyTasks(s, dutyKey);
  const open = [...scheduled, ...hints].filter((t) => !t.done_at);
  const late = open.filter((t) => isOverdue(s, t));
  if (late.length > 0) {
    const fine = late.reduce((sum, t) => sum + s.fine(t), 0);
    return { tone: "late", text: `überfällig${fine > 0 ? ` · ${euro(fine)}` : ""}` };
  }
  if (hints.length > 0) return { tone: "open", text: `Hinweis offen · bis ${formatDeadline(hints[0].due_at)}` };
  if (scheduled.length === 0) return { tone: "idle", text: "nichts offen" };
  const done = scheduled.filter((t) => t.done_at).length;
  if (done === scheduled.length) return { tone: "done", text: "alles erledigt" };
  return { tone: "open", text: `${done} von ${scheduled.length} erledigt` };
}

export const TONE_CLASSES: Record<Tone, string> = {
  done: "bg-teal-50 text-teal-900 ring-teal-200",
  open: "bg-white text-stone-900 ring-stone-200",
  late: "bg-red-50 text-red-900 ring-red-200",
  idle: "bg-stone-50 text-stone-500 ring-stone-200",
};

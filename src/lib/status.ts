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

export const isOverdue = (s: State, t: Task) => !t.done_at && !s.blockedBy(t) && new Date(t.due_at) < s.now;

/** One-line status of a duty for the overview list. */
export function dutyStatus(s: State, dutyKey: string): { tone: Tone; text: string } {
  const { holder, scheduled, hints } = dutyTasks(s, dutyKey);
  if (!holder) return { tone: "idle", text: "Entfällt" };
  const open = [...scheduled, ...hints].filter((t) => !t.done_at);
  const late = open.filter((t) => isOverdue(s, t));
  if (late.length > 0) {
    const fine = late.reduce((sum, t) => sum + s.fine(t), 0);
    return { tone: "late", text: `Überfällig${fine > 0 ? ` · ${euro(fine)}` : ""}` };
  }
  if (hints.length > 0) return { tone: "open", text: `Hinweis bis ${formatDeadline(hints[0].due_at)}` };
  const waiting = scheduled.map((t) => s.blockedBy(t)).find(Boolean);
  if (waiting) return { tone: "open", text: `Wartet auf ${s.memberById.get(waiting.assignee_id)?.name}` };
  if (scheduled.length === 0) return { tone: "idle", text: "Nichts offen" };
  const done = scheduled.filter((t) => t.done_at).length;
  if (done === scheduled.length) return { tone: "done", text: "Erledigt" };
  return { tone: "open", text: `${done} von ${scheduled.length} erledigt` };
}

export const TONE_DOT: Record<Tone, string> = {
  done: "bg-emerald-500",
  open: "bg-amber-400",
  late: "bg-red-500",
  idle: "bg-stone-300",
};

export const TONE_TEXT: Record<Tone, string> = {
  done: "text-stone-600",
  open: "text-stone-600",
  late: "text-red-700",
  idle: "text-stone-400",
};

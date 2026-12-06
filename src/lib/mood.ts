// The bot's mood towards each person: starts friendly, gets worse with missed deadlines and insults,
// recovers with on-time work, friendliness and time. Two separate counters so the bot knows why it is annoyed.
import type { Member, Task, Violation } from "./db";

export type MoodEvent = { member_id: string; kind: "insult" | "nice"; created_at: string };

const DAY = 24 * 3600 * 1000;
const WEEK = 7 * DAY;

/** Points per event (positive = worse mood). */
export const POINTS = {
  missed: 20, // deadline passed without the task done
  lateDone: 5, // done, but after the deadline
  onTime: -10, // done before the deadline
  insult: 10, // insulted the bot (counted once per day)
  nice: -5, // was nice to the bot (counted once per day)
  cleanWeek: -10, // per full week without a new bad event, for each counter
};

/** Tone codes the bot understands; the numbers are the stored roast_level values. */
export const TONE = { friendly: 3, neutral: 0, cheeky: 1, rude: 2 } as const;
export const TONE_LABEL: Record<number, string> = { 3: "freundlich", 0: "sachlich", 1: "frech", 2: "derb" };
export const PILLORY_FROM = 90;

export function toneForScore(score: number): number {
  if (score < 25) return TONE.friendly;
  if (score < 50) return TONE.neutral;
  if (score < 75) return TONE.cheeky;
  return TONE.rude;
}

type Point = { at: number; points: number };

/** Walks the events in time order; every full week without a bad event takes 10 points off. */
function score(points: Point[], now: number): number {
  let value = 0;
  let anchor = points.length ? points[0].at : now;
  const decay = (t: number) => {
    const weeks = Math.floor((t - anchor) / WEEK);
    if (weeks > 0) {
      value = Math.max(0, value + weeks * POINTS.cleanWeek);
      anchor += weeks * WEEK;
    }
  };
  for (const p of [...points].sort((a, b) => a.at - b.at)) {
    if (p.at > now) continue;
    decay(p.at);
    value = Math.min(100, Math.max(0, value + p.points));
    if (p.points > 0) anchor = p.at; // a bad event restarts the clean week
  }
  decay(now);
  return value;
}

export type Mood = {
  slack: number; // points from tasks
  insult: number; // points from chat
  reminderTone: number; // tone for reminders and app events
  chatTone: number; // tone for chat replies
  auto: boolean; // false: admin pinned a fixed tone
  pillory: boolean; // shows up on the weekly list in the group
  missedRecently: number; // missed deadlines in the last 30 days, for the reason text
  insultedRecently: boolean;
  reason: string; // short German explanation, for the app and the bot prompt
};

export function computeMood(
  member: Member & { tone_auto?: boolean },
  tasks: Task[],
  events: MoodEvent[],
  violations: Violation[],
  isBlocked: (t: Task) => boolean,
  now: Date,
): Mood {
  const t = now.getTime();
  const mine = tasks.filter((x) => x.assignee_id === member.id && !isBlocked(x));
  const taskPoints: Point[] = [];
  let missedRecently = 0;
  for (const task of mine) {
    const due = new Date(task.due_at).getTime();
    const done = task.done_at ? new Date(task.done_at).getTime() : null;
    if (done !== null && done <= due) {
      taskPoints.push({ at: done, points: POINTS.onTime });
    } else if (due <= t) {
      taskPoints.push({ at: due, points: POINTS.missed });
      if (done !== null) taskPoints.push({ at: done, points: POINTS.lateDone });
      if (t - due < 30 * DAY) missedRecently++;
    }
  }
  // A released rule fine counts like a missed deadline
  const myFines = violations.filter((v) => v.status === "fined" && v.culprit_id === member.id && v.fined_at);
  for (const v of myFines) taskPoints.push({ at: new Date(v.fined_at!).getTime(), points: POINTS.missed });
  const finesRecently = myFines.filter((v) => t - new Date(v.fined_at!).getTime() < 30 * DAY).length;

  const myEvents = events.filter((e) => e.member_id === member.id);
  const chatPoints: Point[] = myEvents.map((e) => ({
    at: new Date(e.created_at).getTime(),
    points: e.kind === "insult" ? POINTS.insult : POINTS.nice,
  }));
  const insultedRecently = myEvents.some((e) => e.kind === "insult" && t - new Date(e.created_at).getTime() < 14 * DAY);

  const slack = score(taskPoints, t);
  const insult = score(chatPoints, t);
  // Insults hit chat replies fully, reminders only half: one rude message shouldn't mean a week of rude reminders.
  const reminderScore = Math.min(100, slack + insult / 2);
  const chatScore = Math.min(100, slack + insult);
  const auto = member.tone_auto !== false;

  const reasons: string[] = [];
  // Only reasons that still count: points already worked off don't need explaining
  if (slack > 0 && missedRecently > 0) {
    reasons.push(missedRecently === 1 ? "einer verpassten Frist" : `${missedRecently} verpasster Fristen`);
  }
  if (slack > 0 && finesRecently > 0) {
    reasons.push(finesRecently === 1 ? "eines Regelverstoßes" : `${finesRecently} Regelverstößen`);
  }
  if (insult > 0 && insultedRecently) reasons.push("Beleidigungen im Chat");

  return {
    slack,
    insult,
    reminderTone: auto ? toneForScore(reminderScore) : member.roast_level,
    chatTone: auto ? toneForScore(chatScore) : member.roast_level,
    auto,
    pillory: reminderScore >= PILLORY_FROM,
    missedRecently,
    insultedRecently,
    reason: reasons.length ? `wegen ${reasons.join(" und ")}` : "",
  };
}

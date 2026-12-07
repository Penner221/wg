import type { State } from "./data";
import type { DutyItem, HouseRule, Member, Violation } from "./db";

/** How long the fined person may object after a fine is released. */
export const OBJECTION_HOURS = 48;

/** A rule needs this many supporters in total; the proposer counts as one. Nobody can vote a proposal down. */
export const SUPPORT_NEEDED = 3;

/** Approvals needed from flatmates other than the proposer. */
export const APPROVALS_NEEDED = SUPPORT_NEEDED - 1;

export const isInForce = (rule: HouseRule) => rule.status === "active" && rule.active;

/** Others may agree to a proposal once; the proposer can't approve their own. */
export function canApprove(s: State, rule: HouseRule, me: Member): boolean {
  return rule.status === "proposed" && rule.proposed_by !== me.id && !(s.approvals.get(rule.id) ?? []).includes(me.id);
}

/** Rules that are "kueche only" may be reported by the kitchen person and the admin; all others by everyone. */
export function canReport(s: State, rule: HouseRule, me: Member): boolean {
  if (!isInForce(rule)) return false;
  if (rule.reporters === "all" || me.is_admin) return true;
  return s.dutyHolder("kueche", s.period)?.id === me.id;
}

/** The reporter or the admin settles an open report: release the fine or drop it. */
export function canSettle(v: Violation, me: Member): boolean {
  return v.status === "open" && (me.is_admin || v.reported_by === me.id);
}

export function canObject(s: State, v: Violation, me: Member): boolean {
  // One objection per fine: once the admin kept it, it stays
  if (v.status !== "fined" || v.culprit_id !== me.id || !v.fined_at || v.objection) return false;
  return s.now.getTime() - new Date(v.fined_at).getTime() < OBJECTION_HOURS * 3600 * 1000;
}

// --- Duty checklists ---

/** Points currently on a duty's checklist. */
export function checklist(s: State, dutyKey: string): DutyItem[] {
  return s.dutyItems.filter((i) => i.duty_key === dutyKey && i.kind === "add" && i.status === "accepted" && !i.removed_at);
}

/** Open proposals (new points and strikes) for one duty, or for all duties. */
export function itemProposals(s: State, dutyKey?: string): DutyItem[] {
  return s.dutyItems.filter((i) => i.status === "proposed" && (!dutyKey || i.duty_key === dutyKey));
}

export function canApproveItem(s: State, item: DutyItem, me: Member): boolean {
  return item.status === "proposed" && item.proposed_by !== me.id && !(s.itemApprovals.get(item.id) ?? []).includes(me.id);
}

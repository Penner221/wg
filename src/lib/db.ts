import "server-only";
import { createClient } from "@supabase/supabase-js";

// Server-side client with the secret key. Never import this in client components.
export function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL or SUPABASE_SECRET_KEY missing in .env.local");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export type Member = {
  id: string;
  name: string;
  sort_order: number;
  is_admin: boolean;
  roast_level: number;
  tone_auto: boolean;
  phone: string | null;
  login_token: string;
};

export type Duty = { key: string; name: string; sort_order: number; emoji: string };

export type Template = {
  key: string;
  duty_key: string;
  name: string;
  kind: "period" | "week" | "hint";
  hint_hours: number | null;
  base_fine_cents: number;
  daily_fine_cents: number;
  max_fine_cents: number;
  sort_order: number;
};

export type Task = {
  id: string;
  template_key: string;
  assignee_id: string;
  period_index: number;
  slot: number;
  due_at: string;
  created_at: string;
  created_by: string | null;
  note: string | null;
  done_at: string | null;
  done_by: string | null;
};

export type Payment = {
  id: string;
  member_id: string;
  amount_cents: number;
  note: string | null;
  created_at: string;
};

export type Settings = { start_date: string; period_days: number; hint_lock_hours: number };

export type Absence = {
  id: string;
  member_id: string;
  start_date: string;
  end_date: string;
  created_by: string | null;
  created_at: string;
};

export type HouseRule = {
  id: string;
  title: string;
  description: string | null;
  fine_cents: number;
  reporters: "all" | "kueche"; // who may report a violation
  sort_order: number;
  active: boolean; // admin can switch an agreed rule off
  status: "proposed" | "active" | "rejected"; // new rules start as proposals and need approval
  proposed_by: string | null;
  created_at: string;
};

export type RuleApproval = { rule_id: string; member_id: string; created_at: string };

/**
 * A point on a duty's checklist ("what belongs to Bad putzen"). Points are added ("add") or
 * struck ("remove", pointing at target_id) by proposal; a proposal passes with SUPPORT_NEEDED supporters.
 */
export type DutyItem = {
  id: string;
  duty_key: string;
  text: string;
  kind: "add" | "remove";
  target_id: string | null;
  status: "proposed" | "accepted" | "withdrawn";
  removed_at: string | null; // set on an accepted "add" once a removal passed
  proposed_by: string | null;
  created_at: string;
  accepted_at: string | null;
};

export type DutyItemApproval = { item_id: string; member_id: string; created_at: string };

/**
 * A reported rule violation. "open": posted to the group, the WG works out who it was.
 * "fined": counts on the culprit's account. "disputed": culprit objected, the admin decides.
 * "dropped": no fine.
 */
export type Violation = {
  id: string;
  rule_id: string;
  reported_by: string | null;
  suspect_id: string | null;
  culprit_id: string | null;
  note: string | null;
  fine_cents: number;
  status: "open" | "fined" | "disputed" | "dropped";
  source: "app" | "whatsapp";
  objection: string | null;
  created_at: string;
  fined_at: string | null;
  decided_by: string | null;
};

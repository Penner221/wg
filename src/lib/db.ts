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

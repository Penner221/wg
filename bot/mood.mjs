// Fetches the bot's mood towards each member from the web app (the app computes it from tasks and chat events),
// and records chat behaviour (insults, friendliness) that feeds into it.
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const APP_URL = process.env.APP_URL ?? "https://wg-putzplan-lucid-6138.vercel.app";
const KEY = createHash("sha256").update(process.env.SUPABASE_SECRET_KEY ?? "").digest("hex");
const CACHE_MS = 60 * 1000;

let cache = { at: 0, byId: new Map() };

/** Map of member id → { reminderTone, chatTone, pillory, reason, overdue, balance, name }. Empty map if the app is unreachable. */
export async function moods({ fresh = false } = {}) {
  if (!fresh && Date.now() - cache.at < CACHE_MS) return cache.byId;
  try {
    const res = await fetch(`${APP_URL}/api/mood`, { headers: { "x-bot-key": KEY } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { members } = await res.json();
    cache = { at: Date.now(), byId: new Map(members.map((m) => [m.id, m])) };
  } catch (error) {
    console.error("Mood fetch failed:", error.message);
  }
  return cache.byId;
}

/** Counts an insult or a friendly message, at most once per person, kind and day (the database ignores repeats). */
export async function recordChatMood(memberId, kind) {
  const { error } = await db
    .from("mood_events")
    .upsert({ member_id: memberId, kind }, { onConflict: "member_id,kind,day", ignoreDuplicates: true });
  if (error) console.error("Mood event failed:", error.message);
  else cache.at = 0; // next reply sees the new mood
}

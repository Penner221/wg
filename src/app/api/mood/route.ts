import { createHash } from "node:crypto";
import { loadState } from "@/lib/data";
import { euro } from "@/lib/rules";

/**
 * The bot's mood towards every member, for the WhatsApp bot. Only the bot may call it: it sends
 * a hash of the Supabase secret key, which only the app and the bot know.
 */
export async function GET(request: Request) {
  const expected = createHash("sha256").update(process.env.SUPABASE_SECRET_KEY ?? "").digest("hex");
  if (request.headers.get("x-bot-key") !== expected) return new Response("Forbidden", { status: 403 });

  const s = await loadState();
  return Response.json({
    members: s.members.map((m) => {
      const mood = s.mood(m.id);
      const overdue = s.tasks
        .filter((t) => t.assignee_id === m.id && !t.done_at && new Date(t.due_at) < s.now && !s.blockedBy(t))
        .map((t) => s.templateByKey.get(t.template_key)?.name ?? t.template_key);
      const balance = s.accounts.find((a) => a.member.id === m.id)?.balance ?? 0;
      return {
        id: m.id,
        name: m.name,
        reminderTone: mood.reminderTone,
        chatTone: mood.chatTone,
        pillory: mood.pillory,
        reason: mood.reason,
        missedRecently: mood.missedRecently,
        insultedRecently: mood.insultedRecently,
        overdue,
        balance: balance > 0 ? euro(balance) : null,
      };
    }),
  });
}

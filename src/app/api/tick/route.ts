import { loadState } from "@/lib/data";

/** Called by the WhatsApp bot so that scheduled tasks of a new period get created even if nobody opened the app. */
export async function GET() {
  const s = await loadState();
  return Response.json({ period: s.period, tasks: s.tasks.length });
}

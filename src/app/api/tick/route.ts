import { loadState } from "@/lib/data";
import { periodStart } from "@/lib/rules";

/**
 * Called by the WhatsApp bot so that scheduled tasks of a new period get created even if nobody opened the app.
 * Also returns who has which duty, so the bot can announce a new period.
 */
export async function GET() {
  const s = await loadState();
  const assignment = s.assignment(s.period);
  return Response.json({
    period: s.period,
    preview: s.preview,
    start: periodStart(s.settings, s.period).toISOString(),
    end: periodStart(s.settings, s.period + 1).toISOString(),
    tasks: s.tasks.length,
    duties: s.duties.map((d) => ({
      key: d.key,
      name: d.name,
      member: s.dutyHolder(d.key, s.period)?.name ?? null,
      coversFor: assignment.get(d.key)?.coversFor?.name ?? null,
      tasks: s.tasks
        .filter(
          (t) =>
            t.created_by === null &&
            t.period_index === s.period &&
            s.templateByKey.get(t.template_key)?.duty_key === d.key,
        )
        .map((t) => ({ name: s.templateByKey.get(t.template_key)!.name, slot: t.slot, due: t.due_at })),
    })),
  });
}

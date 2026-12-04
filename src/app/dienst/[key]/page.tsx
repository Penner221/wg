import Link from "next/link";
import { notFound } from "next/navigation";
import { TaskRow } from "@/components/task-row";
import { Card, NotLoggedIn } from "@/components/ui";
import { currentMember, loadState } from "@/lib/data";
import { daysAgo, formatDate } from "@/lib/rules";
import { dutyTasks, isOverdue } from "@/lib/status";

export default async function DutyPage({ params }: PageProps<"/dienst/[key]">) {
  const { key } = await params;
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();
  const duty = s.duties.find((d) => d.key === key);
  if (!duty) notFound();

  const { holder, scheduled, all } = dutyTasks(s, key);
  const next = s.dutyHolder(key, s.period + 1);
  // Open hints for anyone (e.g. targeted kitchen hints) and leftovers from earlier periods
  const openHints = all.filter((t) => t.created_by !== null && !t.done_at);
  const leftovers = all.filter((t) => t.created_by === null && t.period_index < s.period && !t.done_at);
  const lastDone = all.filter((t) => t.done_at).map((t) => t.done_at!).sort().at(-1);
  const history = all
    .filter((t) => t.done_at || isOverdue(s, t))
    .sort((a, b) => (b.done_at ?? b.due_at).localeCompare(a.done_at ?? a.due_at))
    .slice(0, 6);

  return (
    <>
      <div>
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">‹ Übersicht</Link>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">{duty.name}</h1>
      </div>

      <Card>
        <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
          <dt className="text-stone-500">Zuständig</dt>
          <dd className="font-medium">{holder ? (holder.id === me.id ? "Du" : holder.name) : "Entfällt diese Periode"}</dd>
          <dt className="text-stone-500">Nächste Periode</dt>
          <dd>{next?.name ?? "Entfällt"}</dd>
          <dt className="text-stone-500">Zuletzt erledigt</dt>
          <dd>{lastDone ? daysAgo(lastDone, s.now) : "noch nie"}</dd>
        </dl>
      </Card>

      {scheduled.length > 0 && (
        <Card title="Diese Periode">
          <ul className="-my-1 divide-y divide-stone-100">
            {scheduled.map((t) => (
              <TaskRow key={t.id} s={s} task={t} showButton={t.assignee_id === me.id} />
            ))}
          </ul>
        </Card>
      )}

      {(openHints.length > 0 || leftovers.length > 0) && (
        <Card title="Noch offen">
          <ul className="-my-1 divide-y divide-stone-100">
            {[...openHints, ...leftovers].map((t) => (
              <TaskRow key={t.id} s={s} task={t} showAssignee showButton={t.assignee_id === me.id} />
            ))}
          </ul>
        </Card>
      )}

      {history.length > 0 && (
        <Card title="Verlauf">
          <ul className="space-y-1 text-sm">
            {history.map((t) => (
              <li key={t.id} className="flex justify-between gap-2">
                <span>
                  {s.memberById.get(t.assignee_id)?.name} · {s.templateByKey.get(t.template_key)?.name}
                </span>
                <span className={`tabular-nums ${t.done_at ? "text-stone-500" : "text-red-700"}`}>
                  {t.done_at ? formatDate(t.done_at) : "überfällig"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

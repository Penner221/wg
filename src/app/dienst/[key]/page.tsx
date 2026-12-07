import Link from "next/link";
import { notFound } from "next/navigation";
import { Checklist } from "@/components/checklist";
import { ChevronIcon } from "@/components/icons";
import { TaskRow } from "@/components/task-row";
import { NotLoggedIn, PageHeader, SectionTitle } from "@/components/ui";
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

  const facts: [string, string][] = [
    ["Zuständig", holder ? (holder.id === me.id ? "Du" : holder.name) : "Entfällt diese Periode"],
    ["Nächste Periode", next?.name ?? "Entfällt"],
    ["Zuletzt erledigt", lastDone ? daysAgo(lastDone, s.now) : "noch nie"],
  ];

  return (
    <>
      <div>
        <Link href="/plan" className="inline-flex h-10 items-center gap-1 text-[15px] font-medium text-brand">
          <span className="rotate-180"><ChevronIcon size={16} strokeWidth={2} /></span>Plan
        </Link>
        <PageHeader title={duty.name} />
      </div>

      <dl className="divide-y divide-line-soft rounded-2xl border border-line bg-white">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 px-4 py-3 text-[15px]">
            <dt className="text-muted">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      {scheduled.length > 0 && (
        <section>
          <SectionTitle>Diese Periode</SectionTitle>
          <ul className="divide-y divide-line-soft rounded-2xl border border-line bg-white">
            {scheduled.map((t) => (
              <TaskRow key={t.id} s={s} task={t} showButton={t.assignee_id === me.id} />
            ))}
          </ul>
        </section>
      )}

      <Checklist s={s} duty={duty} me={me} />

      {(openHints.length > 0 || leftovers.length > 0) && (
        <section>
          <SectionTitle>Noch offen</SectionTitle>
          <ul className="divide-y divide-line-soft rounded-2xl border border-line bg-white">
            {[...openHints, ...leftovers].map((t) => (
              <TaskRow key={t.id} s={s} task={t} showAssignee showButton={t.assignee_id === me.id} />
            ))}
          </ul>
        </section>
      )}

      {history.length > 0 && (
        <section>
          <SectionTitle>Verlauf</SectionTitle>
          <ul className="divide-y divide-line-soft rounded-2xl border border-line bg-white">
            {history.map((t) => (
              <li key={t.id} className="flex justify-between gap-2 px-4 py-3 text-[15px]">
                <span>
                  {s.memberById.get(t.assignee_id)?.name} · {s.templateByKey.get(t.template_key)?.name}
                </span>
                <span className={`tabular-nums ${t.done_at ? "text-muted" : "font-medium text-danger"}`}>
                  {t.done_at ? formatDate(t.done_at) : "überfällig"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

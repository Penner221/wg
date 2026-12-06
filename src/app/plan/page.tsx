import Link from "next/link";
import { addAbsence, deleteAbsence } from "../actions";
import { ActivityList } from "@/components/activity-list";
import { AwayIcon, ChevronIcon } from "@/components/icons";
import { Sheet, SubmitButton } from "@/components/sheet";
import { Avatar, Field, inputClass, NotLoggedIn, PageHeader, SectionTitle } from "@/components/ui";
import { buildActivity } from "@/lib/activity";
import { currentMember, loadState } from "@/lib/data";
import { formatDate, periodStart } from "@/lib/rules";
import { recentShoppingItems } from "@/lib/shopping";
import { dutyStatus, TONE_TEXT } from "@/lib/status";

const DAY = 24 * 3600 * 1000;

export default async function Plan({ searchParams }: PageProps<"/plan">) {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const { ansicht } = await searchParams;
  const showFeed = ansicht === "verlauf";
  const [s, shopping] = await Promise.all([loadState(), showFeed ? recentShoppingItems() : Promise.resolve([])]);

  const pStart = periodStart(s.settings, s.period);
  const pEnd = periodStart(s.settings, s.period + 1);
  const daysLeft = Math.ceil((pEnd.getTime() - s.now.getTime()) / DAY);
  const assignment = s.assignment(s.period);
  const nextDuty = s.duties.find((d) => s.dutyHolder(d.key, s.period + 1)?.id === me.id);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(s.now);
  const absences = s.absences.filter((a) => a.end_date >= today);
  const shortDate = (iso: string) => iso.split("-").reverse().slice(0, 2).join(".") + ".";

  const tab = (active: boolean) =>
    `flex h-10 items-center justify-center rounded-[10px] text-sm ${
      active ? "bg-white font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "font-medium text-muted"
    }`;

  return (
    <>
      <PageHeader
        title="Plan"
        sub={`Periode ${s.period + 1} · ${formatDate(pStart)} – ${formatDate(new Date(pEnd.getTime() - 1))} · ${
          s.preview ? "startet bald" : `noch ${daysLeft} ${daysLeft === 1 ? "Tag" : "Tage"}`
        }`}
      />

      <nav aria-label="Ansicht" className="grid grid-cols-2 rounded-xl bg-[#eceae6] p-[3px]">
        <Link href="/plan" aria-current={!showFeed ? "page" : undefined} className={tab(!showFeed)}>
          Dienste
        </Link>
        <Link href="/plan?ansicht=verlauf" aria-current={showFeed ? "page" : undefined} className={tab(showFeed)}>
          Verlauf
        </Link>
      </nav>

      {showFeed ? (
        <section className="px-1">
          <ActivityList items={buildActivity(s, shopping, 40)} now={s.now} />
        </section>
      ) : (
        <>
          <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl border border-line bg-white">
            {s.duties.map((d) => {
              const holder = s.dutyHolder(d.key, s.period);
              const mine = holder?.id === me.id;
              const st = dutyStatus(s, d.key);
              const cover = assignment.get(d.key)?.coversFor;
              return (
                <li key={d.key}>
                  <Link
                    href={`/dienst/${d.key}`}
                    className={`flex items-center gap-3 px-4 py-3 hover:bg-canvas ${mine ? "bg-brand-tint" : ""}`}
                  >
                    {holder ? <Avatar name={holder.name} me={mine} /> : <span className="size-9" />}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold">{d.name}</span>
                      <span className={`block truncate text-[13px] ${mine ? "text-body" : "text-muted"}`}>
                        {holder ? (mine ? "Du" : holder.name) : "–"}
                        {cover && ` für ${cover.name}`} · <span className={TONE_TEXT[st.tone]}>{st.text}</span>
                      </span>
                    </span>
                    <span className="text-[#a1a1aa]"><ChevronIcon size={16} strokeWidth={2} /></span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {nextDuty && (
            <section>
              <SectionTitle>Ab {formatDate(pEnd)} bist du dran mit</SectionTitle>
              <div className="rounded-2xl border border-line bg-white px-4 py-3.5 text-base font-semibold">{nextDuty.name}</div>
            </section>
          )}

          <section>
            <SectionTitle>Abwesenheit</SectionTitle>
            {absences.length > 0 && (
              <ul className="mb-2 divide-y divide-line-soft rounded-2xl border border-line bg-white">
                {absences.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 px-4 py-3 text-[15px]">
                    <span>
                      {s.memberById.get(a.member_id)?.name} · {shortDate(a.start_date)} – {shortDate(a.end_date)}
                    </span>
                    {(a.member_id === me.id || me.is_admin) && (
                      <form action={deleteAbsence}>
                        <input type="hidden" name="absenceId" value={a.id} />
                        <button className="h-9 rounded-lg px-2 text-sm font-medium text-muted hover:text-ink">Entfernen</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Sheet
              title="Abwesenheit eintragen"
              sub="Ab 7 Tagen Abwesenheit in einer Periode hast du dort keinen Dienst. Der Flur entfällt dann, und wer Flur hätte, übernimmt deinen Dienst."
              triggerClassName="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-line bg-white text-[15px] font-medium text-ink hover:bg-canvas"
              trigger={<><AwayIcon size={18} />Abwesenheit eintragen</>}
            >
              <form action={addAbsence} className="space-y-4">
                {me.is_admin && (
                  <Field label="Wer?">
                    <select name="memberId" defaultValue={me.id} className={inputClass}>
                      {s.members.map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </Field>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Von">
                    <input type="date" name="startDate" required className={inputClass} />
                  </Field>
                  <Field label="Bis">
                    <input type="date" name="endDate" required className={inputClass} />
                  </Field>
                </div>
                <SubmitButton>Eintragen</SubmitButton>
              </form>
            </Sheet>
          </section>
        </>
      )}
    </>
  );
}

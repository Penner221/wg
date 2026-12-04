import Link from "next/link";
import { sendDutyHint, sendKitchenHint } from "./actions";
import { TaskRow } from "@/components/task-row";
import { Button, Card, Dot, NotLoggedIn } from "@/components/ui";
import { currentMember, hintLockReason, loadState } from "@/lib/data";
import type { Task } from "@/lib/db";
import { euro, formatDate, periodStart } from "@/lib/rules";
import { dutyStatus, TONE_DOT, TONE_TEXT } from "@/lib/status";

const DAY = 24 * 3600 * 1000;

const HINTS = [
  ["muell_hint", "Müll ist voll"],
  ["pfand_hint", "Pfand ist voll"],
  ["kueche_hint", "Küche unaufgeräumt"],
] as const;

export default async function Home() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();

  if (s.period < 0) {
    return (
      <Card title="Putzplan">
        <p className="text-sm">Der Putzplan startet am {formatDate(periodStart(s.settings, 0))}.</p>
      </Card>
    );
  }

  /** Scheduled tasks of the current period, anything overdue, and hints. */
  const isActive = (t: Task) =>
    t.created_by !== null || t.period_index === s.period || new Date(t.due_at) < s.now;
  const myOpen = s.tasks.filter((t) => t.assignee_id === me.id && !t.done_at && isActive(t));
  const myDuty = s.duties.find((d) => s.dutyHolder(d.key, s.period)?.id === me.id);
  const myBalance = s.accounts.find((a) => a.member.id === me.id)?.balance ?? 0;
  const pStart = periodStart(s.settings, s.period);
  const pEnd = periodStart(s.settings, s.period + 1);
  const daysLeft = Math.ceil((pEnd.getTime() - s.now.getTime()) / DAY);

  return (
    <>
      {/* Summary: who, which period, own balance */}
      <section className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{me.name}</h1>
          <p className="text-sm text-stone-500">
            Periode {s.period + 1} · {formatDate(pStart)} – {formatDate(new Date(pEnd.getTime() - 1))} · noch{" "}
            {daysLeft} {daysLeft === 1 ? "Tag" : "Tage"}
          </p>
        </div>
        <Link href="/konto" className="text-right">
          <div className="text-xs text-stone-500">Offen</div>
          <div className={`text-sm font-semibold tabular-nums ${myBalance > 0 ? "text-red-700" : ""}`}>
            {euro(Math.max(0, myBalance))}
          </div>
        </Link>
      </section>

      <Card title="Deine Aufgaben" aside={myDuty ? `Dienst: ${myDuty.name}` : undefined}>
        {myOpen.length === 0 ? (
          <p className="py-1 text-sm text-stone-500">Keine offenen Aufgaben.</p>
        ) : (
          <ul className="-my-1 divide-y divide-stone-100">
            {myOpen.map((t) => (
              <TaskRow key={t.id} s={s} task={t} showButton />
            ))}
          </ul>
        )}
        {myDuty?.key === "kueche" && (
          <details className="mt-3 border-t border-stone-100 pt-3">
            <summary className="cursor-pointer text-sm text-stone-700">Küchen-Hinweis senden</summary>
            <form action={sendKitchenHint} className="mt-3 space-y-2">
              <select name="target" className="w-full rounded-md border border-stone-300 bg-white p-2 text-sm">
                <option value="all">An alle, ohne Strafe</option>
                {s.members
                  .filter((m) => m.id !== me.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>An {m.name}, 24 h Frist mit Strafe</option>
                  ))}
              </select>
              <input
                name="note"
                placeholder="Worum geht es?"
                className="w-full rounded-md border border-stone-300 bg-white p-2 text-sm"
              />
              <Button>Senden</Button>
            </form>
          </details>
        )}
      </Card>

      <Card title="Dienste">
        <ul className="-my-1 divide-y divide-stone-100">
          {s.duties.map((d) => {
            const holder = s.dutyHolder(d.key, s.period);
            const st = dutyStatus(s, d.key);
            return (
              <li key={d.key}>
                <Link href={`/dienst/${d.key}`} className="-mx-4 flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50">
                  <span className="w-24 shrink-0 text-sm font-medium">{d.name}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-stone-600">
                    {holder?.id === me.id ? "Du" : holder?.name}
                  </span>
                  <span className={`flex items-center gap-1.5 text-xs ${TONE_TEXT[st.tone]}`}>
                    <Dot className={TONE_DOT[st.tone]} />
                    {st.text}
                  </span>
                  <span aria-hidden="true" className="text-stone-300">›</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Hinweis senden">
        <div className="flex flex-wrap gap-2">
          {HINTS.map(([key, label]) => {
            const lock = hintLockReason(s, key);
            return (
              <form key={key} action={sendDutyHint}>
                <input type="hidden" name="templateKey" value={key} />
                <Button variant="secondary" disabled={!!lock}>{label}</Button>
              </form>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-stone-500">
          Geht an die zuständige Person, Frist 24 Stunden. Ausgegraut: Hinweis läuft bereits oder wurde gerade erledigt.
        </p>
      </Card>
    </>
  );
}

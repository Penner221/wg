import Link from "next/link";
import { sendDutyHint, sendKitchenHint } from "./actions";
import { TaskRow } from "@/components/task-row";
import { Button, Card, NotLoggedIn } from "@/components/ui";
import { currentMember, hintLockReason, loadState } from "@/lib/data";
import type { Task } from "@/lib/db";
import { euro, formatDate, periodStart } from "@/lib/rules";
import { dutyStatus, TONE_CLASSES } from "@/lib/status";

const DAY = 24 * 3600 * 1000;

const HINTS = [
  ["muell_hint", "🗑️ Müll voll"],
  ["pfand_hint", "🍾 Pfand voll"],
  ["kueche_hint", "🍳 Küche chaotisch"],
] as const;

export default async function Home() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();

  if (s.period < 0) {
    return (
      <Card title={`Hi ${me.name}`}>
        <p>Der Putzplan startet am {formatDate(periodStart(s.settings, 0))}.</p>
        <p className="mt-2 text-sm text-stone-500">Bis dahin darfst du noch dreckig sein.</p>
      </Card>
    );
  }

  /** Scheduled tasks of the current period, anything overdue, and hints. */
  const isActive = (t: Task) =>
    t.created_by !== null || t.period_index === s.period || new Date(t.due_at) < s.now;
  const myOpen = s.tasks.filter((t) => t.assignee_id === me.id && !t.done_at && isActive(t));
  const myDuty = s.duties.find((d) => s.dutyHolder(d.key, s.period)?.id === me.id);
  const myBalance = s.accounts.find((a) => a.member.id === me.id)?.balance ?? 0;
  const wgOpen = s.accounts.reduce((sum, a) => sum + Math.max(0, a.balance), 0);
  const pEnd = periodStart(s.settings, s.period + 1);
  const daysLeft = Math.ceil((pEnd.getTime() - s.now.getTime()) / DAY);
  const broadcast = s.broadcasts.find((b) => s.now.getTime() - new Date(b.created_at).getTime() < 3 * DAY);

  return (
    <>
      {/* Greeting, period and own balance in one compact line */}
      <section className="flex items-end justify-between gap-3 px-1">
        <div>
          <h1 className="text-2xl font-bold">Hi {me.name}</h1>
          <p className="text-sm text-stone-500">
            Periode {s.period + 1} · noch {daysLeft} {daysLeft === 1 ? "Tag" : "Tage"} · Dienst:{" "}
            {myDuty ? `${myDuty.emoji} ${myDuty.name}` : "–"}
          </p>
        </div>
        <Link
          href="/konto"
          className={`shrink-0 rounded-full px-3 py-1 text-sm font-medium ${
            myBalance > 0 ? "bg-red-100 text-red-800" : "bg-teal-100 text-teal-800"
          }`}
        >
          {myBalance > 0 ? `${euro(myBalance)} offen` : "0 € offen"}
        </Link>
      </section>

      {/* My tasks */}
      <Card>
        {myOpen.length === 0 ? (
          <p className="text-teal-800">Nichts offen. Ausnahmsweise vorbildlich.</p>
        ) : (
          <ul className="space-y-2">
            {myOpen.map((t) => (
              <TaskRow key={t.id} s={s} task={t} showButton />
            ))}
          </ul>
        )}
        {myDuty?.key === "kueche" && (
          <details className="mt-3 rounded-xl bg-stone-50 p-3">
            <summary className="cursor-pointer text-sm font-medium">Küchen-Hinweis verteilen</summary>
            <form action={sendKitchenHint} className="mt-3 space-y-2">
              <select name="target" className="w-full rounded-xl border border-stone-300 bg-white p-2">
                <option value="all">An alle (ohne Strafe)</option>
                {s.members
                  .filter((m) => m.id !== me.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>An {m.name} (24 h, sonst Strafe)</option>
                  ))}
              </select>
              <input
                name="note"
                placeholder="Deine Pfanne steht seit 3 Tagen rum"
                className="w-full rounded-xl border border-stone-300 bg-white p-2"
              />
              <Button>Senden</Button>
            </form>
          </details>
        )}
      </Card>

      {broadcast && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          📢 {broadcast.payload.from}: {broadcast.payload.text}
        </p>
      )}

      {/* The whole flat at a glance */}
      <section className="grid grid-cols-2 gap-2">
        {s.duties.map((d) => {
          const holder = s.dutyHolder(d.key, s.period);
          const st = dutyStatus(s, d.key);
          return (
            <Link
              key={d.key}
              href={`/dienst/${d.key}`}
              className={`rounded-2xl p-3 ring-1 transition active:scale-[0.98] ${TONE_CLASSES[st.tone]}`}
            >
              <div className="text-sm opacity-70">{d.emoji} {d.name}</div>
              <div className="text-lg font-semibold">{holder?.id === me.id ? "Du" : holder?.name}</div>
              <div className="text-sm">{st.text}</div>
            </Link>
          );
        })}
        <Link href="/konto" className="rounded-2xl bg-white p-3 ring-1 ring-stone-200 active:scale-[0.98]">
          <div className="text-sm opacity-70">💸 Strafen</div>
          <div className="text-lg font-semibold">{euro(wgOpen)}</div>
          <div className="text-sm text-stone-500">offen in der WG</div>
        </Link>
      </section>

      {/* Quick hints */}
      <Card title="Hinweis schicken">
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
          Geht an die Person mit dem Dienst. Sie hat 24 h Zeit.
          {HINTS.some(([k]) => hintLockReason(s, k)) && " Ausgegraut = läuft schon oder gerade erst erledigt."}
        </p>
      </Card>
    </>
  );
}

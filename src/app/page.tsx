import Link from "next/link";
import { addAbsence, addShoppingItem, deleteAbsence, markShoppingBought, sendDutyHint, sendKitchenHint, updateProfile } from "./actions";
import { TaskRow } from "@/components/task-row";
import { Button, Card, Dot, NotLoggedIn } from "@/components/ui";
import { currentMember, hintLockReason, loadState } from "@/lib/data";
import type { Task } from "@/lib/db";
import { euro, formatDate, periodStart } from "@/lib/rules";
import { dutyStatus, TONE_DOT, TONE_TEXT } from "@/lib/status";
import { TONE_LABEL } from "@/lib/mood";
import { openShoppingItems } from "@/lib/shopping";

const DAY = 24 * 3600 * 1000;

const HINTS = [
  ["muell_hint", "Müll ist voll"],
  ["pfand_hint", "Pfand ist voll"],
  ["kueche_hint", "Küche unaufgeräumt"],
] as const;

export default async function Home() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const [s, shopping] = await Promise.all([loadState(), openShoppingItems()]);

  const hasDefaultName = /^Person \d+$/.test(me.name);

  const profileForm = (
    <form action={updateProfile} className="space-y-2">
      <label className="block text-xs text-stone-500">
        Name
        <input
          name="name"
          required
          minLength={2}
          maxLength={30}
          defaultValue={hasDefaultName ? "" : me.name}
          placeholder="Dein Vorname"
          className="mt-1 w-full rounded-md border border-stone-300 bg-white p-2 text-sm text-stone-900"
        />
      </label>
      <label className="block text-xs text-stone-500">
        WhatsApp-Nummer (optional)
        <input
          name="phone"
          type="tel"
          defaultValue={me.phone ? `+${me.phone}` : ""}
          placeholder="0151 …"
          className="mt-1 w-full rounded-md border border-stone-300 bg-white p-2 text-sm text-stone-900"
        />
      </label>
      <p className="text-xs text-stone-500">Mit Nummer erkennt dich der Bot, wenn du ihm in der Gruppe schreibst.</p>
      <Button>Speichern</Button>
    </form>
  );

  // First visit: everyone starts as "Person N" and names themselves.
  if (hasDefaultName) {
    return (
      <Card title="Willkommen">
        <p className="mb-3 text-sm">Wie heißt du? So erscheinst du im Putzplan und beim Bot.</p>
        {profileForm}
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
  const iAmAway = s.absentIds(s.period).has(me.id);
  const assignment = s.assignment(s.period);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(s.now);
  const upcomingAbsences = s.absences.filter((a) => a.end_date >= today);
  const myMood = s.mood(me.id);
  const shortDate = (iso: string) => iso.split("-").reverse().slice(0, 2).join(".") + ".";

  return (
    <>
      {s.preview && (
        <p className="rounded-md border border-stone-300 bg-white px-4 py-3 text-sm">
          Vorschau: Der Putzplan startet am {formatDate(pStart)} Bis dahin kann noch nichts abgehakt werden.
        </p>
      )}

      {/* Summary: who, which period, own balance */}
      <section className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{me.name}</h1>
          <p className="text-sm text-stone-500">
            Periode {s.period + 1} · {formatDate(pStart)} – {formatDate(new Date(pEnd.getTime() - 1))} ·{" "}
            {s.preview ? "startet bald" : <>noch {daysLeft} {daysLeft === 1 ? "Tag" : "Tage"}</>}
          </p>
        </div>
        <Link href="/konto" className="text-right">
          <div className="text-xs text-stone-500">Offen</div>
          <div className={`text-sm font-semibold tabular-nums ${myBalance > 0 ? "text-red-700" : ""}`}>
            {euro(Math.max(0, myBalance))}
          </div>
        </Link>
      </section>

      {(() => {
        const pending = s.violations.filter((v) => v.status === "open" || v.status === "disputed").length;
        return pending > 0 ? (
          <Link
            href="/regeln"
            className="block rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-stone-800 hover:bg-amber-100"
          >
            🚨 {pending === 1 ? "Eine offene Meldung" : `${pending} offene Meldungen`} zu Regelverstößen · klären ›
          </Link>
        ) : null;
      })()}

      <Card title="Deine Aufgaben" aside={myDuty ? `Dienst: ${myDuty.name}` : iAmAway ? "Abwesend" : undefined}>
        {myOpen.length === 0 ? (
          <p className="py-1 text-sm text-stone-500">
            {iAmAway ? "Du bist in dieser Periode abwesend eingetragen." : "Keine offenen Aufgaben."}
          </p>
        ) : (
          <ul className="-my-1 divide-y divide-stone-100">
            {myOpen.map((t) => (
              <TaskRow key={t.id} s={s} task={t} showButton />
            ))}
          </ul>
        )}
        {myDuty?.key === "kueche" && !s.preview && (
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
                    {holder ? (holder.id === me.id ? "Du" : holder.name) : "–"}
                    {assignment.get(d.key)?.coversFor && (
                      <span className="text-stone-400"> für {assignment.get(d.key)!.coversFor!.name}</span>
                    )}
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

      <Card
        title="Einkaufsliste"
        aside={(() => {
          const buyer = s.dutyHolder("pfand", s.period);
          return buyer ? `Einkauf: ${buyer.id === me.id ? "du" : buyer.name}` : undefined;
        })()}
      >
        {shopping.length === 0 ? (
          <p className="text-sm text-stone-500">Nichts auf der Liste.</p>
        ) : (
          <ul className="-my-1 mb-2 divide-y divide-stone-100">
            {shopping.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  {item.text}
                  <span className="text-xs text-stone-400">
                    {" "}
                    · {s.memberById.get(item.added_by ?? "")?.name ?? "jemand"}
                    {item.source === "whatsapp" ? " per WhatsApp" : ""}
                  </span>
                </span>
                <form action={markShoppingBought}>
                  <input type="hidden" name="itemId" value={item.id} />
                  <button className="text-xs text-stone-500 underline hover:text-stone-800">Gekauft</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addShoppingItem} className="mt-2 flex gap-2">
          <input
            name="text"
            required
            maxLength={100}
            placeholder="Was fehlt? z. B. Salz"
            className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white p-2 text-sm"
          />
          <Button variant="secondary">Hinzufügen</Button>
        </form>
        <p className="mt-2 text-xs text-stone-500">Geht auch per WhatsApp: Bot markieren und schreiben, was fehlt.</p>
      </Card>

      <Card title="Hinweis senden">
        <form action={sendDutyHint} className="space-y-2">
          <input
            name="note"
            maxLength={200}
            placeholder="Was genau? (optional, z. B. Gelber Sack quillt über)"
            className="w-full rounded-md border border-stone-300 bg-white p-2 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            {HINTS.map(([key, label]) => (
              <Button key={key} variant="secondary" name="templateKey" value={key} disabled={!!hintLockReason(s, key)}>
                {label}
              </Button>
            ))}
          </div>
        </form>
        <p className="mt-2 text-xs text-stone-500">
          Geht mit deinem Text an die zuständige Person, Frist 24 Stunden. Ausgegraut: Hinweis läuft bereits oder wurde gerade erledigt.
        </p>
      </Card>

      <Card title="Abwesenheit">
        {upcomingAbsences.length > 0 && (
          <ul className="-my-1 mb-2 divide-y divide-stone-100">
            {upcomingAbsences.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {s.memberById.get(a.member_id)?.name} · {shortDate(a.start_date)} – {shortDate(a.end_date)}
                </span>
                {(a.member_id === me.id || me.is_admin) && (
                  <form action={deleteAbsence}>
                    <input type="hidden" name="absenceId" value={a.id} />
                    <button className="text-xs text-stone-500 underline hover:text-stone-800">Entfernen</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        <details>
          <summary className="cursor-pointer text-sm text-stone-700">Abwesenheit eintragen</summary>
          <form action={addAbsence} className="mt-3 space-y-2">
            {me.is_admin && (
              <select name="memberId" defaultValue={me.id} className="w-full rounded-md border border-stone-300 bg-white p-2 text-sm">
                {s.members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            )}
            <div className="flex gap-2">
              <label className="flex-1 text-xs text-stone-500">
                Von
                <input type="date" name="startDate" required className="mt-1 w-full rounded-md border border-stone-300 p-2 text-sm text-stone-900" />
              </label>
              <label className="flex-1 text-xs text-stone-500">
                Bis
                <input type="date" name="endDate" required className="mt-1 w-full rounded-md border border-stone-300 p-2 text-sm text-stone-900" />
              </label>
            </div>
            <Button>Eintragen</Button>
          </form>
        </details>
        <p className="mt-2 text-xs text-stone-500">
          Ab 7 Tagen Abwesenheit in einer Periode hast du dort keinen Dienst. Der Flur entfällt dann, und wer Flur
          hätte, übernimmt deinen Dienst.
        </p>
      </Card>

      <Card title="Profil">
        <p className="mb-3 text-sm">
          Bot-Laune dir gegenüber: <span className="font-medium">{TONE_LABEL[myMood.reminderTone]}</span>
          {myMood.reason && <span className="text-stone-500"> {myMood.reason}</span>}
          {myMood.pillory && <span className="text-red-700"> · du stehst auf der Schandliste</span>}
        </p>
        <details>
          <summary className="cursor-pointer text-sm text-stone-700">Name und Nummer ändern</summary>
          <div className="mt-3">{profileForm}</div>
        </details>
      </Card>
    </>
  );
}

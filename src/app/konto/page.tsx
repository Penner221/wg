import Link from "next/link";
import { recordPayment } from "../actions";
import { ChevronIcon, SettingsIcon } from "@/components/icons";
import { ProfileForm } from "@/components/profile-form";
import { Sheet, SubmitButton } from "@/components/sheet";
import { Avatar, Field, inputClass, NotLoggedIn, PageHeader, SectionTitle } from "@/components/ui";
import { currentMember, loadState } from "@/lib/data";
import { TONE_LABEL } from "@/lib/mood";
import { euro, formatDate } from "@/lib/rules";

const box = "rounded-2xl border border-line bg-white";

export default async function Konto() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();
  const kasse = s.payments.reduce((sum, p) => sum + p.amount_cents, 0);
  const openTotal = s.accounts.reduce((sum, a) => sum + Math.max(0, a.balance), 0);
  const mine = s.accounts.find((a) => a.member.id === me.id);
  const myBalance = Math.max(0, mine?.balance ?? 0);
  const myMood = s.mood(me.id);
  // Highest debt first, me last among equals
  const accounts = [...s.accounts].sort((a, b) => b.balance - a.balance || Number(a.member.id === me.id) - Number(b.member.id === me.id));

  return (
    <>
      <PageHeader title="Konto" />

      <div className={`${box} p-5`}>
        <div className="text-[13px] text-muted">Du schuldest der WG-Kasse</div>
        <div className={`mt-0.5 text-4xl font-bold tracking-tight tabular-nums ${myBalance > 0 ? "text-danger" : ""}`}>
          {euro(myBalance)}
        </div>
        <div className={`mt-1.5 text-[13px] font-medium ${myBalance > 0 ? "text-body" : "text-brand"}`}>
          {myBalance > 0 ? "Bezahlt wird einmal im Monat in die WG-Kasse." : "Alles bezahlt."}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className={`${box} px-4 py-3.5`}>
          <div className="text-[13px] text-muted">Offen in der WG</div>
          <div className="mt-0.5 text-xl font-bold tabular-nums">{euro(openTotal)}</div>
        </div>
        <div className={`${box} px-4 py-3.5`}>
          <div className="text-[13px] text-muted">In der Kasse</div>
          <div className="mt-0.5 text-xl font-bold tabular-nums">{euro(kasse)}</div>
        </div>
      </div>

      <section>
        <SectionTitle>Alle</SectionTitle>
        <ul className={`${box} divide-y divide-line-soft`}>
          {accounts.map((a) => {
            const isMe = a.member.id === me.id;
            const lines = [
              ...a.fined.map(({ task, cents }) => ({
                key: task.id,
                text: `${s.templateByKey.get(task.template_key)!.name}, fällig ${formatDate(task.due_at)}${task.done_at ? "" : " · noch offen"}`,
                cents,
              })),
              ...a.ruleFines.map((v) => ({
                key: v.id,
                text: `${s.ruleById.get(v.rule_id)?.title ?? "Regelverstoß"}, ${formatDate(v.fined_at ?? v.created_at)}`,
                cents: v.fine_cents,
              })),
            ];
            return (
              <li key={a.member.id}>
                <details className="group">
                  <summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 px-4 py-2.5">
                    <Avatar name={a.member.name} me={isMe} size={32} />
                    <span className="flex-1 text-[15px]">{isMe ? "Du" : a.member.name}</span>
                    <span className={`text-[15px] tabular-nums ${a.balance > 0 ? "font-semibold text-danger" : "text-muted"}`}>
                      {euro(Math.max(0, a.balance))}
                    </span>
                    <span className="text-[#a1a1aa] transition-transform group-open:rotate-90">
                      <ChevronIcon size={16} strokeWidth={2} />
                    </span>
                  </summary>
                  <ul className="space-y-1 px-4 pb-3 pl-[60px] text-[13px] text-body">
                    {lines.length === 0 && <li className="text-muted">Keine Strafen.</li>}
                    {lines.map((l) => (
                      <li key={l.key} className="flex justify-between gap-2">
                        <span>{l.text}</span>
                        <span className="tabular-nums">{euro(l.cents)}</span>
                      </li>
                    ))}
                    <li className="flex justify-between gap-2 border-t border-line-soft pt-1 text-muted">
                      <span>Strafen gesamt / bezahlt</span>
                      <span className="tabular-nums">
                        {euro(a.finesTotal)} / {euro(a.paid)}
                      </span>
                    </li>
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 px-1 text-[13px] text-muted">
          Strafen für Aufgaben steigen täglich, bis die Aufgabe erledigt ist. Strafen für Regelverstöße sind fest.
        </p>
        {me.is_admin && (
          <div className="mt-2">
            <Sheet
              title="Zahlung eintragen"
              triggerClassName="flex h-12 w-full items-center justify-center rounded-xl border border-line bg-white text-[15px] font-medium text-ink hover:bg-canvas"
              trigger="Zahlung eintragen"
            >
              <form action={recordPayment} className="space-y-4">
                <Field label="Wer hat bezahlt?">
                  <select name="memberId" className={inputClass}>
                    {s.members.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Betrag in €">
                  <input name="amount" inputMode="decimal" required placeholder="5,00" className={inputClass} />
                </Field>
                <SubmitButton>Eintragen</SubmitButton>
              </form>
            </Sheet>
          </div>
        )}
      </section>

      <section id="profil" className="scroll-mt-6">
        <SectionTitle>Profil</SectionTitle>
        <div className={`${box} p-4`}>
          <p className="mb-4 text-[15px] text-body">
            Bot-Laune dir gegenüber: <strong className="font-semibold text-ink">{TONE_LABEL[myMood.reminderTone]}</strong>
            {myMood.reason && <span className="text-muted"> {myMood.reason}</span>}
            {myMood.pillory && <span className="font-medium text-danger"> · du stehst auf der Schandliste</span>}
          </p>
          <ProfileForm me={me} />
        </div>
      </section>

      {me.is_admin && (
        <Link href="/admin" className={`${box} flex h-13 items-center gap-3 px-4 text-[15px] font-medium hover:bg-canvas`}>
          <SettingsIcon size={18} />
          <span className="flex-1">Verwaltung</span>
          <span className="text-[#a1a1aa]"><ChevronIcon size={16} strokeWidth={2} /></span>
        </Link>
      )}
    </>
  );
}

import { recordPayment } from "../actions";
import { Button, Card, NotLoggedIn } from "@/components/ui";
import { currentMember, loadState } from "@/lib/data";
import { euro, formatDate } from "@/lib/rules";

export default async function Konto() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();
  const kasse = s.payments.reduce((sum, p) => sum + p.amount_cents, 0);

  return (
    <>
      <Card title="💸 Strafkonto">
        <p className="mb-3 text-sm text-stone-500">
          Offene Strafen wachsen täglich weiter, bis die Aufgabe erledigt ist. Bezahlt wird einmal im
          Monat in die WG-Kasse.
        </p>
        <ul className="divide-y divide-stone-100">
          {s.accounts.map((a) => (
            <li key={a.member.id} className="py-3">
              <details>
                <summary className="flex cursor-pointer items-baseline justify-between">
                  <span className="font-medium">{a.member.name}</span>
                  <span className={a.balance > 0 ? "font-semibold text-red-700" : "text-teal-700"}>
                    {a.balance > 0 ? `schuldet ${euro(a.balance)}` : "nichts offen"}
                  </span>
                </summary>
                <ul className="mt-2 space-y-1 text-sm text-stone-600">
                  {a.fined.map(({ task, cents }) => (
                    <li key={task.id} className="flex justify-between">
                      <span>
                        {s.templateByKey.get(task.template_key)!.name} (fällig {formatDate(task.due_at)})
                        {!task.done_at && <span className="text-red-700"> · noch offen</span>}
                      </span>
                      <span>{euro(cents)}</span>
                    </li>
                  ))}
                  <li className="flex justify-between border-t border-stone-100 pt-1">
                    <span>Strafen gesamt / bezahlt</span>
                    <span>{euro(a.finesTotal)} / {euro(a.paid)}</span>
                  </li>
                </ul>
              </details>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">WG-Kasse (alle Zahlungen): <strong>{euro(kasse)}</strong></p>
      </Card>

      {me.is_admin && (
        <Card title="Zahlung eintragen">
          <form action={recordPayment} className="flex flex-wrap gap-2">
            <select name="memberId" className="rounded-xl border border-stone-300 p-2">
              {s.members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            <input
              name="amount"
              inputMode="decimal"
              placeholder="Betrag in €"
              className="w-28 rounded-xl border border-stone-300 p-2"
            />
            <Button>Eintragen</Button>
          </form>
        </Card>
      )}
    </>
  );
}

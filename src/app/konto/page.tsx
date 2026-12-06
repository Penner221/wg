import { recordPayment } from "../actions";
import { Button, Card, NotLoggedIn } from "@/components/ui";
import { currentMember, loadState } from "@/lib/data";
import { euro, formatDate } from "@/lib/rules";

export default async function Konto() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();
  const kasse = s.payments.reduce((sum, p) => sum + p.amount_cents, 0);
  const openTotal = s.accounts.reduce((sum, a) => sum + Math.max(0, a.balance), 0);

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Strafkonto</h1>

      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <div className="text-xs text-stone-500">Offen in der WG</div>
          <div className="text-lg font-semibold tabular-nums">{euro(openTotal)}</div>
        </div>
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <div className="text-xs text-stone-500">WG-Kasse eingezahlt</div>
          <div className="text-lg font-semibold tabular-nums">{euro(kasse)}</div>
        </div>
      </section>

      <Card title="Pro Person">
        <ul className="-my-1 divide-y divide-stone-100">
          {s.accounts.map((a) => (
            <li key={a.member.id} className="py-2.5">
              <details>
                <summary className="flex cursor-pointer items-baseline justify-between text-sm">
                  <span className="font-medium">{a.member.name}</span>
                  <span className={`tabular-nums ${a.balance > 0 ? "font-medium text-red-700" : "text-stone-500"}`}>
                    {a.balance > 0 ? euro(a.balance) : "–"}
                  </span>
                </summary>
                <ul className="mt-2 space-y-1 text-xs text-stone-600">
                  {a.fined.map(({ task, cents }) => (
                    <li key={task.id} className="flex justify-between gap-2">
                      <span>
                        {s.templateByKey.get(task.template_key)!.name}, fällig {formatDate(task.due_at)}
                        {!task.done_at && <span className="text-red-700"> · noch offen</span>}
                      </span>
                      <span className="tabular-nums">{euro(cents)}</span>
                    </li>
                  ))}
                  {a.ruleFines.map((v) => (
                    <li key={v.id} className="flex justify-between gap-2">
                      <span>
                        {s.ruleById.get(v.rule_id)?.title ?? "Regelverstoß"}, {formatDate(v.fined_at ?? v.created_at)}
                      </span>
                      <span className="tabular-nums">{euro(v.fine_cents)}</span>
                    </li>
                  ))}
                  <li className="flex justify-between border-t border-stone-100 pt-1">
                    <span>Strafen gesamt / bezahlt</span>
                    <span className="tabular-nums">{euro(a.finesTotal)} / {euro(a.paid)}</span>
                  </li>
                </ul>
              </details>
            </li>
          ))}
        </ul>
        <p className="mt-3 border-t border-stone-100 pt-3 text-xs text-stone-500">
          Offene Strafen für Aufgaben steigen täglich, bis die Aufgabe erledigt ist. Strafen für Regelverstöße sind fest. Bezahlt wird einmal im Monat in die WG-Kasse.
        </p>
      </Card>

      {me.is_admin && (
        <Card title="Zahlung eintragen">
          <form action={recordPayment} className="flex flex-wrap gap-2">
            <select name="memberId" className="rounded-md border border-stone-300 bg-white p-2 text-sm">
              {s.members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            <input
              name="amount"
              inputMode="decimal"
              placeholder="Betrag in €"
              className="w-28 rounded-md border border-stone-300 p-2 text-sm"
            />
            <Button>Eintragen</Button>
          </form>
        </Card>
      )}
    </>
  );
}

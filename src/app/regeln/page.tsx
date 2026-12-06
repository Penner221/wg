import {
  approveRule,
  decideObjection,
  dropViolation,
  objectViolation,
  proposeRule,
  releaseViolation,
  reportViolation,
  withdrawRule,
} from "../rule-actions";
import { Button, Card, NotLoggedIn } from "@/components/ui";
import { currentMember, loadState } from "@/lib/data";
import type { Violation } from "@/lib/db";
import { euro, formatDate } from "@/lib/rules";
import {
  APPROVALS_NEEDED,
  canApprove,
  canObject,
  canReport,
  canSettle,
  isInForce,
  OBJECTION_HOURS,
} from "@/lib/violations";

const field = "w-full rounded-md border border-stone-300 bg-white p-2 text-sm";

export default async function Regeln() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();
  const name = (id: string | null) => (id ? (s.memberById.get(id)?.name ?? "?") : "?");
  const ruleTitle = (v: Violation) => s.ruleById.get(v.rule_id)?.title ?? "Regel";

  const pending = s.violations.filter((v) => v.status === "open" || v.status === "disputed");
  const recent = s.violations.filter((v) => v.status === "fined" || v.status === "dropped").slice(0, 10);
  const reportable = s.rules.filter((r) => canReport(s, r, me));
  const activeRules = s.rules.filter(isInForce);
  const proposals = s.rules.filter((r) => r.status === "proposed");

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Regeln</h1>

      <Card title="Offene Meldungen" aside={pending.length ? `${pending.length}` : undefined}>
        {pending.length === 0 ? (
          <p className="text-sm text-stone-500">Nichts zu klären.</p>
        ) : (
          <ul className="-my-1 divide-y divide-stone-100">
            {pending.map((v) => (
              <li key={v.id} className="space-y-2 py-3 text-sm">
                <div>
                  <span className="font-medium">{ruleTitle(v)}</span>
                  <span className="text-stone-500"> · {euro(v.fine_cents)}</span>
                  <div className="text-xs text-stone-500">
                    Gemeldet von {name(v.reported_by)}
                    {v.source === "whatsapp" && " per WhatsApp"}, {formatDate(v.created_at, true)}
                    {v.suspect_id && ` · Verdacht: ${name(v.suspect_id)}`}
                  </div>
                  {v.note && <div className="text-xs text-stone-600">„{v.note}“</div>}
                </div>

                {v.status === "open" && canSettle(v, me) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={releaseViolation} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="violationId" value={v.id} />
                      <select name="culpritId" defaultValue={v.suspect_id ?? ""} required className="rounded-md border border-stone-300 bg-white p-2 text-sm">
                        <option value="" disabled>Wer war&apos;s?</option>
                        {s.members.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                      <Button>Strafe freigeben</Button>
                    </form>
                    <form action={dropViolation}>
                      <input type="hidden" name="violationId" value={v.id} />
                      <button className="text-xs text-stone-500 underline hover:text-stone-800">Verwerfen</button>
                    </form>
                  </div>
                )}
                {v.status === "open" && !canSettle(v, me) && (
                  <p className="text-xs text-stone-500">
                    Klärt in der Gruppe, wer es war. Freigeben kann {name(v.reported_by)} oder der Admin.
                  </p>
                )}

                {v.status === "disputed" && (
                  <div className="rounded-md bg-amber-50 p-2 text-xs text-stone-700">
                    Einspruch von {name(v.culprit_id)}
                    {v.objection ? `: „${v.objection}“` : ""}. Der Admin entscheidet.
                    {me.is_admin && (
                      <form action={decideObjection} className="mt-2 flex gap-2">
                        <input type="hidden" name="violationId" value={v.id} />
                        <Button name="decision" value="keep">Strafe bleibt</Button>
                        <Button variant="secondary" name="decision" value="drop">Strafe aufheben</Button>
                      </form>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Verstoß melden">
        {reportable.length === 0 ? (
          <p className="text-sm text-stone-500">Gerade gibt es keine Regel, die du melden kannst.</p>
        ) : (
          <form action={reportViolation} className="space-y-2">
            <select name="ruleId" required className={field}>
              {reportable.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({euro(r.fine_cents)})
                </option>
              ))}
            </select>
            <select name="suspectId" defaultValue="" className={field}>
              <option value="">Wer war&apos;s? Weiß ich nicht</option>
              {s.members
                .filter((m) => m.id !== me.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>Verdacht: {m.name}</option>
                ))}
            </select>
            <input name="note" maxLength={200} placeholder="Was genau? (optional)" className={field} />
            <Button>Melden</Button>
          </form>
        )}
        <p className="mt-2 text-xs text-stone-500">
          Die Meldung kommt sofort in die WhatsApp-Gruppe. Dort klärt ihr, wer es war, dann gibt die meldende Person die
          Strafe hier frei. Geht auch per WhatsApp: Bot markieren und schreiben, was passiert ist.
        </p>
      </Card>

      <Card title="Regeln der WG">
        {activeRules.length === 0 ? (
          <p className="text-sm text-stone-500">Noch keine Regeln eingetragen.</p>
        ) : (
          <ul className="-my-1 divide-y divide-stone-100">
            {activeRules.map((r) => (
              <li key={r.id} className="py-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{r.title}</span>
                  <span className="shrink-0 tabular-nums text-stone-600">{euro(r.fine_cents)}</span>
                </div>
                {r.description && <p className="mt-0.5 text-xs text-stone-600">{r.description}</p>}
                {r.reporters === "kueche" && <p className="mt-0.5 text-xs text-stone-400">Melden: nur Küchendienst</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Regelvorschläge" aside={proposals.length ? `${proposals.length}` : undefined}>
        {proposals.length > 0 && (
          <ul className="-my-1 mb-3 divide-y divide-stone-100">
            {proposals.map((r) => {
              const agreed = (s.approvals.get(r.id) ?? []).map((id) => name(id));
              return (
                <li key={r.id} className="space-y-1.5 py-2.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">{r.title}</span>
                    <span className="shrink-0 tabular-nums text-stone-600">{euro(r.fine_cents)}</span>
                  </div>
                  {r.description && <p className="text-xs text-stone-600">{r.description}</p>}
                  <p className="text-xs text-stone-500">
                    Vorschlag von {name(r.proposed_by)}
                    {r.reporters === "kueche" && " · melden: nur Küchendienst"} · Zustimmung {agreed.length}/{APPROVALS_NEEDED}
                    {agreed.length > 0 && ` (${agreed.join(", ")})`}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    {canApprove(s, r, me) && (
                      <form action={approveRule}>
                        <input type="hidden" name="ruleId" value={r.id} />
                        <Button>Zustimmen</Button>
                      </form>
                    )}
                    {(r.proposed_by === me.id || me.is_admin) && (
                      <form action={withdrawRule}>
                        <input type="hidden" name="ruleId" value={r.id} />
                        <button className="text-xs text-stone-500 underline hover:text-stone-800">
                          {r.proposed_by === me.id ? "Zurückziehen" : "Ablehnen"}
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <details open={proposals.length === 0}>
          <summary className="cursor-pointer text-sm text-stone-700">Neue Regel vorschlagen</summary>
          <form action={proposeRule} className="mt-2 space-y-2">
            <input name="title" required maxLength={120} placeholder="z. B. Geschirr über Nacht stehen lassen" className={field} />
            <textarea name="description" rows={2} maxLength={600} placeholder="Genauer erklärt (optional)" className={field} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <input name="fine" inputMode="decimal" placeholder="Strafe" className="w-20 rounded-md border border-stone-300 bg-white p-2" />
              <span className="text-stone-500">€</span>
              <select name="reporters" defaultValue="all" className="rounded-md border border-stone-300 bg-white p-2">
                <option value="all">Melden: alle</option>
                <option value="kueche">Melden: nur Küchendienst</option>
              </select>
            </div>
            <Button>Vorschlagen</Button>
          </form>
        </details>
        <p className="mt-2 text-xs text-stone-500">
          Ein Vorschlag gilt, sobald {APPROVALS_NEEDED === 1 ? "eine andere Person" : `${APPROVALS_NEEDED} andere`} zugestimmt hat. Der Bot
          kündigt Vorschläge und neue Regeln in der Gruppe an.
        </p>
      </Card>

      {recent.length > 0 && (
        <Card title="Zuletzt entschieden">
          <ul className="-my-1 divide-y divide-stone-100">
            {recent.map((v) => (
              <li key={v.id} className="space-y-2 py-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span>
                    {ruleTitle(v)}
                    <span className="text-xs text-stone-500">
                      {" "}
                      · {v.status === "fined" ? name(v.culprit_id) : "verworfen"}, {formatDate(v.fined_at ?? v.created_at)}
                    </span>
                  </span>
                  <span className={`shrink-0 tabular-nums ${v.status === "fined" ? "text-red-700" : "text-stone-400 line-through"}`}>
                    {euro(v.fine_cents)}
                  </span>
                </div>
                {canObject(s, v, me) && (
                  <details>
                    <summary className="cursor-pointer text-xs text-stone-600 underline">
                      Einspruch einlegen (bis {OBJECTION_HOURS} h nach der Strafe)
                    </summary>
                    <form action={objectViolation} className="mt-2 space-y-2">
                      <input type="hidden" name="violationId" value={v.id} />
                      <input name="objection" required maxLength={300} placeholder="Warum war das nicht ich?" className={field} />
                      <Button variant="secondary">Einspruch senden</Button>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

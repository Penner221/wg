import {
  approveRule,
  decideObjection,
  dropViolation,
  objectViolation,
  proposeRule,
  releaseViolation,
  withdrawRule,
} from "../rule-actions";
import { PlusIcon } from "@/components/icons";
import { ViolationSheet } from "@/components/quick-actions";
import { Sheet, SubmitButton } from "@/components/sheet";
import { Button, Chip, Field, inputClass, NotLoggedIn, PageHeader, SectionTitle } from "@/components/ui";
import { ago } from "@/lib/activity";
import { currentMember, loadState } from "@/lib/data";
import type { Violation } from "@/lib/db";
import { euro } from "@/lib/rules";
import { APPROVALS_NEEDED, canApprove, canObject, canSettle, isInForce, OBJECTION_HOURS } from "@/lib/violations";

const box = "rounded-2xl border border-line bg-white";

export default async function Regeln() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();
  const name = (id: string | null) => (id ? (s.memberById.get(id)?.name ?? "?") : "?");
  const ruleTitle = (v: Violation) => s.ruleById.get(v.rule_id)?.title ?? "Regel";

  const pending = s.violations.filter((v) => v.status === "open" || v.status === "disputed");
  const recent = s.violations.filter((v) => v.status === "fined" || v.status === "dropped").slice(0, 10);
  const activeRules = s.rules.filter(isInForce);
  const proposals = s.rules.filter((r) => r.status === "proposed");

  return (
    <>
      <PageHeader
        title="Regeln"
        right={
          <Sheet
            title="Regel vorschlagen"
            sub={`Gilt, sobald ${APPROVALS_NEEDED === 1 ? "eine andere Person" : `${APPROVALS_NEEDED} andere`} zustimmt. Der Bot kündigt es in der Gruppe an.`}
            triggerClassName="mt-1.5 flex h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 text-sm font-medium text-ink hover:bg-canvas"
            trigger={<><PlusIcon size={16} strokeWidth={2.2} />Vorschlagen</>}
          >
            <form action={proposeRule} className="space-y-4">
              <Field label="Regel">
                <input name="title" required maxLength={120} placeholder="z. B. Geschirr über Nacht stehen lassen" className={inputClass} />
              </Field>
              <Field label="Genauer erklärt (optional)">
                <textarea name="description" rows={2} maxLength={600} className={`${inputClass} h-auto py-3`} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Strafe in €">
                  <input name="fine" inputMode="decimal" placeholder="1,00" className={inputClass} />
                </Field>
                <Field label="Melden darf">
                  <select name="reporters" defaultValue="all" className={inputClass}>
                    <option value="all">jede Person</option>
                    <option value="kueche">nur Küchendienst</option>
                  </select>
                </Field>
              </div>
              <SubmitButton>Vorschlagen</SubmitButton>
            </form>
          </Sheet>
        }
      />

      {pending.length > 0 && (
        <section>
          <SectionTitle>Zu klären · {pending.length}</SectionTitle>
          <div className="space-y-2">
            {pending.map((v) => (
              <div key={v.id} className={`${box} border-[#f1d3b3] p-4`}>
                <div className="flex justify-between gap-3">
                  <span className="text-base font-semibold">{ruleTitle(v)}</span>
                  <span className="shrink-0 text-[15px] font-semibold">{euro(v.fine_cents)}</span>
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  Gemeldet von {name(v.reported_by)}
                  {v.source === "whatsapp" && " per WhatsApp"} · {ago(v.created_at, s.now)}
                  {v.suspect_id && ` · Verdacht: ${name(v.suspect_id)}`}
                  {v.note && ` · „${v.note}“`}
                </p>

                {v.status === "open" &&
                  (canSettle(v, me) ? (
                    <div className="mt-4 space-y-3">
                      <form action={releaseViolation} className="space-y-3">
                        <input type="hidden" name="violationId" value={v.id} />
                        <div className="text-[13px] font-semibold text-muted">Wer war&apos;s?</div>
                        <div className="flex flex-wrap gap-2">
                          {s.members.map((m) => (
                            <Chip key={m.id} name="culpritId" value={m.id} required defaultChecked={m.id === v.suspect_id}>
                              {m.name}
                            </Chip>
                          ))}
                        </div>
                        <SubmitButton>Strafe freigeben</SubmitButton>
                      </form>
                      <form action={dropViolation}>
                        <input type="hidden" name="violationId" value={v.id} />
                        <Button variant="secondary" full>Verwerfen</Button>
                      </form>
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-body">
                      Klärt in der Gruppe, wer es war. Freigeben kann {name(v.reported_by)} oder der Admin.
                    </p>
                  ))}

                {v.status === "disputed" && (
                  <div className="mt-3 rounded-xl bg-warn-soft p-3 text-sm text-body">
                    Einspruch von {name(v.culprit_id)}
                    {v.objection ? `: „${v.objection}“` : ""}. Der Admin entscheidet.
                    {me.is_admin && (
                      <form action={decideObjection} className="mt-3 grid grid-cols-2 gap-2">
                        <input type="hidden" name="violationId" value={v.id} />
                        <Button name="decision" value="keep">Strafe bleibt</Button>
                        <Button variant="secondary" name="decision" value="drop">Aufheben</Button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {proposals.length > 0 && (
        <section>
          <SectionTitle>Abstimmung · {proposals.length}</SectionTitle>
          <div className="space-y-2">
            {proposals.map((r) => {
              const agreed = (s.approvals.get(r.id) ?? []).map((id) => name(id));
              return (
                <div key={r.id} className={`${box} p-4`}>
                  <div className="flex justify-between gap-3">
                    <span className="text-base font-semibold">{r.title}</span>
                    <span className="shrink-0 text-[15px] font-semibold">{euro(r.fine_cents)}</span>
                  </div>
                  {r.description && <p className="mt-1 text-sm text-body">{r.description}</p>}
                  <p className="mt-1 text-[13px] text-muted">
                    Vorschlag von {name(r.proposed_by)}
                    {r.reporters === "kueche" && " · melden: nur Küchendienst"} · Zustimmung {agreed.length}/{APPROVALS_NEEDED}
                    {agreed.length > 0 && ` (${agreed.join(", ")})`}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {canApprove(s, r, me) && (
                      <form action={approveRule}>
                        <input type="hidden" name="ruleId" value={r.id} />
                        <Button variant="soft">Zustimmen</Button>
                      </form>
                    )}
                    {(r.proposed_by === me.id || me.is_admin) && (
                      <form action={withdrawRule}>
                        <input type="hidden" name="ruleId" value={r.id} />
                        <Button variant="quiet">{r.proposed_by === me.id ? "Zurückziehen" : "Ablehnen"}</Button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionTitle>Gilt in der WG</SectionTitle>
        {activeRules.length === 0 ? (
          <p className={`${box} px-4 py-4 text-[15px] text-muted`}>Noch keine Regeln. Schlag oben eine vor.</p>
        ) : (
          <ul className={`${box} divide-y divide-line-soft`}>
            {activeRules.map((r) => (
              <li key={r.id} className="px-4 py-3.5">
                <div className="flex justify-between gap-3">
                  <span className="text-[15px] font-semibold">{r.title}</span>
                  <span className="shrink-0 text-[15px] text-body">{euro(r.fine_cents)}</span>
                </div>
                {r.description && <p className="mt-1 text-[13px] leading-relaxed text-muted">{r.description}</p>}
                {r.reporters === "kueche" && <p className="mt-1 text-[13px] text-muted">Melden: nur Küchendienst</p>}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2">
          <ViolationSheet s={s} me={me} asTile={false} />
        </div>
      </section>

      {recent.length > 0 && (
        <section>
          <SectionTitle>Zuletzt entschieden</SectionTitle>
          <ul className={`${box} divide-y divide-line-soft`}>
            {recent.map((v) => (
              <li key={v.id} className="px-4 py-3">
                <div className="flex justify-between gap-3 text-[15px]">
                  <span>
                    {ruleTitle(v)}
                    <span className="text-[13px] text-muted">
                      {" "}
                      · {v.status === "fined" ? name(v.culprit_id) : "verworfen"}, {ago(v.fined_at ?? v.created_at, s.now)}
                    </span>
                  </span>
                  <span className={`shrink-0 tabular-nums ${v.status === "fined" ? "font-medium text-danger" : "text-muted line-through"}`}>
                    {euro(v.fine_cents)}
                  </span>
                </div>
                {canObject(s, v, me) && (
                  <Sheet
                    title="Einspruch einlegen"
                    sub={`Geht bis ${OBJECTION_HOURS} h nach der Strafe. Der Admin entscheidet, bis dahin zählt die Strafe nicht.`}
                    triggerClassName="mt-1 h-9 text-sm font-medium text-brand"
                    trigger="Einspruch einlegen"
                  >
                    <form action={objectViolation} className="space-y-4">
                      <input type="hidden" name="violationId" value={v.id} />
                      <Field label="Warum warst du es nicht?">
                        <input name="objection" required maxLength={300} className={inputClass} />
                      </Field>
                      <SubmitButton>Einspruch senden</SubmitButton>
                    </form>
                  </Sheet>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

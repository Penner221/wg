// "Was gehört dazu": the agreed checklist of a duty, plus open proposals to add or strike points.
import { approveItem, proposeItem, proposeRemoval, withdrawItem } from "@/app/rule-actions";
import { PlusIcon } from "@/components/icons";
import { Sheet, SubmitButton } from "@/components/sheet";
import { Button, Field, inputClass, SectionTitle } from "@/components/ui";
import type { State } from "@/lib/data";
import type { Duty, Member } from "@/lib/db";
import { canApproveItem, checklist, itemProposals, SUPPORT_NEEDED } from "@/lib/violations";

const box = "rounded-2xl border border-line bg-white";

export function Checklist({ s, duty, me }: { s: State; duty: Duty; me: Member }) {
  const name = (id: string | null) => (id ? (s.memberById.get(id)?.name ?? "?") : "?");
  const points = checklist(s, duty.key);
  const proposals = itemProposals(s, duty.key);
  const struck = new Set(proposals.filter((p) => p.kind === "remove").map((p) => p.target_id));

  return (
    <>
      <section>
        <SectionTitle
          aside={
            <Sheet
              title="Punkt vorschlagen"
              sub={`Was gehört zu „${duty.name}“? Der Punkt gilt, sobald ${SUPPORT_NEEDED} Leute dafür sind (du zählst mit).`}
              triggerClassName="inline-flex items-center gap-1 font-medium text-brand"
              trigger={<><PlusIcon size={14} strokeWidth={2.4} />Vorschlagen</>}
            >
              <form action={proposeItem} className="space-y-4">
                <input type="hidden" name="dutyKey" value={duty.key} />
                <Field label="Punkt">
                  <input name="text" required minLength={2} maxLength={200} placeholder="z. B. Spiegel putzen" className={inputClass} />
                </Field>
                <SubmitButton>Vorschlagen</SubmitButton>
              </form>
            </Sheet>
          }
        >
          Was gehört dazu
        </SectionTitle>
        {points.length === 0 ? (
          <p className={`${box} px-4 py-3 text-[15px] text-muted`}>
            Noch nichts festgelegt. Schlag vor, was zu diesem Dienst gehört.
          </p>
        ) : (
          <ul className={`divide-y divide-line-soft ${box}`}>
            {points.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
                <span>{p.text}</span>
                {struck.has(p.id) ? (
                  <span className="shrink-0 text-[13px] text-muted">Streichen läuft</span>
                ) : (
                  <form action={proposeRemoval} className="shrink-0">
                    <input type="hidden" name="itemId" value={p.id} />
                    <button type="submit" className="text-[13px] text-muted hover:text-ink">
                      Streichen?
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {proposals.length > 0 && (
        <section>
          <SectionTitle>Abstimmung · {proposals.length}</SectionTitle>
          <div className="space-y-2">
            {proposals.map((p) => {
              const agreed = (s.itemApprovals.get(p.id) ?? []).map((id) => name(id));
              return (
                <div key={p.id} className={`${box} p-4`}>
                  <span className="text-base font-semibold">
                    {p.kind === "remove" ? `Streichen: ${p.text}` : p.text}
                  </span>
                  <p className="mt-1 text-[13px] text-muted">
                    Vorschlag von {name(p.proposed_by)} · Dafür {agreed.length + 1}/{SUPPORT_NEEDED}
                    {agreed.length > 0 && ` (${agreed.join(", ")})`}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {canApproveItem(s, p, me) && (
                      <form action={approveItem}>
                        <input type="hidden" name="itemId" value={p.id} />
                        <Button variant="soft">Zustimmen</Button>
                      </form>
                    )}
                    {p.proposed_by === me.id && (
                      <form action={withdrawItem}>
                        <input type="hidden" name="itemId" value={p.id} />
                        <Button variant="quiet">Zurückziehen</Button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

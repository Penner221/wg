// The three actions on the start screen (Einkauf, Hinweis an Dienst, Regelverstoß) and the kitchen
// duty's own reminder. Each opens a bottom sheet with ready-made choices.
import type { ReactNode } from "react";
import { addShoppingItem, sendDutyHint, sendKitchenHint } from "@/app/actions";
import { reportViolation } from "@/app/rule-actions";
import type { State } from "@/lib/data";
import { hintLockReason } from "@/lib/data";
import type { Member } from "@/lib/db";
import { euro } from "@/lib/rules";
import type { ShoppingPreset } from "@/lib/shopping";
import { canReport } from "@/lib/violations";
import { BellIcon, BottleIcon, CartIcon, FlagIcon, InfoIcon, PotIcon, TrashIcon } from "./icons";
import { Sheet, SubmitButton } from "./sheet";
import { Chip, Field, inputClass, OptionRow } from "./ui";

const tile =
  "flex h-[72px] w-full flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-white px-1 text-center text-[13px] leading-tight font-medium text-ink hover:bg-[#fbfbfa] focus-visible:outline-2 focus-visible:outline-brand";

function TileLabel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <>
      {icon}
      <span>{children}</span>
    </>
  );
}

/** Einkauf: quick picks plus free text; free text can be remembered as a new quick pick. */
export function ShoppingSheet({ s, presets, asTile = true }: { s: State; presets: ShoppingPreset[]; asTile?: boolean }) {
  const buyer = s.dutyHolder("pfand", s.period);
  return (
    <Sheet
      title="Was fehlt?"
      sub={`Kommt auf die Einkaufsliste${buyer ? `, ${buyer.name} kauft ein` : ""}.`}
      triggerClassName={asTile ? tile : "flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-white"}
      triggerLabel={asTile ? undefined : "Etwas auf die Liste setzen"}
      trigger={asTile ? <TileLabel icon={<CartIcon />}>Einkauf</TileLabel> : <CartIcon />}
    >
      <form action={addShoppingItem} className="space-y-5">
        {presets.length > 0 && (
          <div>
            <div className="mb-2 text-[13px] font-semibold text-muted">Häufig</div>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <Chip key={p.id} type="checkbox" name="preset" value={p.text}>
                  {p.text}
                </Chip>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-2.5">
          <Field label="Etwas anderes">
            <input name="text" maxLength={100} placeholder="z. B. Backpapier" className={inputClass} />
          </Field>
          <label className="flex min-h-11 items-center gap-3 text-[15px] text-body">
            <input type="checkbox" name="remember" className="size-5 accent-brand" />
            Als Vorschlag merken
          </label>
        </div>
        <SubmitButton>Auf die Liste</SubmitButton>
      </form>
    </Sheet>
  );
}

const HINTS = [
  { key: "muell_hint", duty: "muell", label: "Müll ist voll", Icon: TrashIcon },
  { key: "pfand_hint", duty: "pfand", label: "Pfand ist voll", Icon: BottleIcon },
  { key: "kueche_hint", duty: "kueche", label: "Küche ist chaotisch", Icon: PotIcon },
] as const;

/** Hinweis an Dienst: tell the person on duty that something needs doing now. */
export function HintSheet({ s }: { s: State }) {
  return (
    <Sheet
      title="Hinweis an Dienst"
      sub="Die zuständige Person bekommt Bescheid, der Bot schreibt es in die Gruppe."
      triggerClassName={tile}
      trigger={<TileLabel icon={<BellIcon />}>Hinweis an Dienst</TileLabel>}
    >
      <form action={sendDutyHint} className="space-y-5">
        <div className="space-y-2">
          {HINTS.map(({ key, duty, label, Icon }) => {
            const holder = s.dutyHolder(duty, s.period);
            const tpl = s.templateByKey.get(key);
            const lock = hintLockReason(s, key);
            const fine = tpl && tpl.base_fine_cents > 0 ? `, sonst ${euro(tpl.base_fine_cents)}` : "";
            return (
              <OptionRow
                key={key}
                name="templateKey"
                value={key}
                disabled={!!lock || !holder}
                icon={<Icon />}
                title={label}
                sub={lock ?? (holder ? `an ${holder.name} · ${tpl?.hint_hours ?? 24} h Zeit${fine}` : "Dienst entfällt gerade")}
              />
            );
          })}
        </div>
        <Field label="Was genau? (optional)">
          <input name="note" maxLength={200} placeholder="z. B. Gelber Sack quillt über" className={inputClass} />
        </Field>
        <SubmitButton disabled={s.preview}>{s.preview ? "Geht ab Start des Plans" : "Bescheid geben"}</SubmitButton>
      </form>
    </Sheet>
  );
}

/** Regelverstoß: pick the rule, say who it was if you know, the group sorts out the rest. */
export function ViolationSheet({ s, me, asTile = true }: { s: State; me: Member; asTile?: boolean }) {
  const rules = s.rules.filter((r) => canReport(s, r, me));
  return (
    <Sheet
      title="Regelverstoß"
      sub="Geht in die Gruppe. Strafe erst, wenn geklärt ist, wer es war."
      triggerClassName={
        asTile
          ? tile
          : "flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-line bg-white text-[15px] font-medium text-ink"
      }
      trigger={asTile ? <TileLabel icon={<FlagIcon />}>Regelverstoß</TileLabel> : <><FlagIcon size={18} />Verstoß melden</>}
    >
      {rules.length === 0 ? (
        <p className="pb-2 text-[15px] text-body">Es gibt noch keine Regel, die du melden kannst.</p>
      ) : (
        <form action={reportViolation} className="space-y-5">
          <div>
            <div className="mb-2 text-[13px] font-semibold text-muted">Welche Regel?</div>
            <div className="space-y-2">
              {rules.map((r, i) => (
                <OptionRow
                  key={r.id}
                  name="ruleId"
                  value={r.id}
                  defaultChecked={rules.length === 1 && i === 0}
                  title={r.title}
                  sub={r.description ?? undefined}
                  right={euro(r.fine_cents)}
                />
              ))}
            </div>
          </div>
          <div>
            <div className="mb-2 text-[13px] font-semibold text-muted">Wer war&apos;s?</div>
            <div className="flex flex-wrap gap-2">
              <Chip name="suspectId" value="" defaultChecked>
                Weiß ich nicht
              </Chip>
              {s.members
                .filter((m) => m.id !== me.id)
                .map((m) => (
                  <Chip key={m.id} name="suspectId" value={m.id}>
                    {m.name}
                  </Chip>
                ))}
            </div>
          </div>
          <Field label="Was genau? (optional)">
            <input name="note" maxLength={200} placeholder="z. B. Krümel neben dem Toaster" className={inputClass} />
          </Field>
          <SubmitButton>In der Gruppe melden</SubmitButton>
        </form>
      )}
    </Sheet>
  );
}

/** Only for the kitchen person: remind someone (with a fine) or everyone (without) to clear their stuff away. */
export function KitchenSheet({ s, me }: { s: State; me: Member }) {
  const tpl = s.templateByKey.get("kueche_target");
  return (
    <Sheet
      title="Ans Aufräumen erinnern"
      sub="Nur du siehst das, solange du Küchendienst hast."
      triggerClassName="flex h-12 w-full items-center justify-center gap-2 border-t border-line-soft text-[15px] font-semibold text-brand"
      trigger={<><BellIcon size={18} strokeWidth={2} />Jemanden ans Aufräumen erinnern</>}
    >
      <form action={sendKitchenHint} className="space-y-5">
        <div>
          <div className="mb-2 text-[13px] font-semibold text-muted">Wer soll aufräumen?</div>
          <div className="flex flex-wrap gap-2">
            <Chip name="target" value="all" required>
              Alle
            </Chip>
            {s.members
              .filter((m) => m.id !== me.id)
              .map((m) => (
                <Chip key={m.id} name="target" value={m.id} required>
                  {m.name}
                </Chip>
              ))}
          </div>
        </div>
        <div className="flex gap-2.5 rounded-xl bg-brand-tint px-3.5 py-3 text-sm text-body">
          <span className="mt-0.5 shrink-0 text-brand"><InfoIcon size={18} /></span>
          Eine Person hat {tpl?.hint_hours ?? 24} h Zeit{tpl && tpl.base_fine_cents > 0 ? `, sonst ${euro(tpl.base_fine_cents)}` : ""}.
          An „Alle“ geht ohne Strafe.
        </div>
        <Field label="Was genau? (optional)">
          <input name="note" maxLength={200} placeholder="z. B. Topf von gestern" className={inputClass} />
        </Field>
        <SubmitButton>Erinnern</SubmitButton>
      </form>
    </Sheet>
  );
}

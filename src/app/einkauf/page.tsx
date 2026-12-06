import { addShoppingItem, markShoppingBought, removeShoppingPreset } from "../actions";
import { ChatIcon, CheckIcon, CloseIcon, PlusIcon } from "@/components/icons";
import { NotLoggedIn, PageHeader, SectionTitle } from "@/components/ui";
import { ago } from "@/lib/activity";
import { currentMember, loadState } from "@/lib/data";
import { recentShoppingItems, shoppingPresets } from "@/lib/shopping";

export default async function Einkauf() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const [s, items, presets] = await Promise.all([loadState(), recentShoppingItems(), shoppingPresets()]);
  const buyer = s.dutyHolder("pfand", s.period);
  const open = items.filter((i) => !i.done_at).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const bought = items.filter((i) => i.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)).slice(0, 8);
  const onList = new Set(open.map((i) => i.text.toLowerCase()));
  const name = (id: string | null) => (id ? (s.memberById.get(id)?.name ?? "Jemand") : "Jemand");

  return (
    <>
      <PageHeader
        title="Einkauf"
        sub={buyer ? (buyer.id === me.id ? "Du kaufst diese Periode ein" : `${buyer.name} kauft diese Periode ein`) : undefined}
      />

      <form action={addShoppingItem} className="flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Was fehlt?</span>
          <input
            name="text"
            required
            maxLength={100}
            placeholder="Was fehlt?"
            className="block h-12 w-full rounded-xl border border-[#d4d2cd] bg-white px-3.5 text-base placeholder:text-[#8a8a8f] focus:border-brand focus:outline-2 focus:outline-brand-soft"
          />
        </label>
        <button aria-label="Auf die Liste" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-white hover:bg-brand-dark">
          <PlusIcon size={22} strokeWidth={2.2} />
        </button>
      </form>

      {presets.length > 0 && (
        <section>
          <SectionTitle>Häufig</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => {
              const already = onList.has(p.text.toLowerCase());
              return (
                <form key={p.id} action={addShoppingItem}>
                  <input type="hidden" name="preset" value={p.text} />
                  <button
                    disabled={already}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#d4d2cd] bg-white px-3.5 text-[15px] font-medium text-ink hover:border-brand disabled:border-brand disabled:bg-brand-soft disabled:text-brand"
                  >
                    {already ? <CheckIcon size={14} strokeWidth={3} /> : <PlusIcon size={14} strokeWidth={2.4} />}
                    {p.text}
                  </button>
                </form>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionTitle>{open.length ? `Fehlt · ${open.length}` : "Fehlt"}</SectionTitle>
        {open.length === 0 ? (
          <p className="rounded-2xl border border-line bg-white px-4 py-4 text-[15px] text-muted">Nichts auf der Liste.</p>
        ) : (
          <ul className="divide-y divide-line-soft rounded-2xl border border-line bg-white">
            {open.map((i) => (
              <li key={i.id} className="flex items-center gap-3.5 px-4 py-3">
                <form action={markShoppingBought} className="shrink-0">
                  <input type="hidden" name="itemId" value={i.id} />
                  <button
                    aria-label={`${i.text} als gekauft abhaken`}
                    className="group flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    <span className="flex size-7 items-center justify-center rounded-full border-2 border-[#b9b6b0] text-transparent group-hover:border-brand group-hover:text-brand group-active:bg-brand group-active:text-white">
                      <CheckIcon size={16} strokeWidth={3} />
                    </span>
                  </button>
                </form>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-medium">{i.text}</div>
                  <div className="mt-0.5 text-[13px] text-muted">
                    {name(i.added_by)}
                    {i.source === "whatsapp" ? " · per WhatsApp" : ""} · {ago(i.created_at, s.now)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {bought.length > 0 && (
        <section>
          <SectionTitle>Zuletzt gekauft</SectionTitle>
          <ul className="divide-y divide-line px-1">
            {bought.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-[15px] text-muted">
                <span className="line-through">{i.text}</span>
                <span className="text-[13px]">
                  {name(i.done_by)} · {ago(i.done_at!, s.now)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex gap-2.5 rounded-xl bg-[#eceae6] px-3.5 py-3 text-sm text-body">
        <span className="mt-0.5 shrink-0"><ChatIcon size={18} /></span>
        Geht auch in der WhatsApp-Gruppe: Bot markieren und schreiben, was fehlt.
      </div>

      {presets.length > 0 && (
        <details className="px-1 text-[15px]">
          <summary className="flex h-11 cursor-pointer list-none items-center font-medium text-muted hover:text-ink">
            Vorschläge bearbeiten
          </summary>
          <p className="mb-2 text-[13px] text-muted">
            Neue Vorschläge entstehen beim Hinzufügen über „Heute“ mit „Als Vorschlag merken“.
          </p>
          <ul className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <li key={p.id}>
                <form action={removeShoppingPreset}>
                  <input type="hidden" name="presetId" value={p.id} />
                  <button
                    aria-label={`Vorschlag ${p.text} entfernen`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-chip px-3.5 text-[15px] text-ink hover:bg-[#e2ded7]"
                  >
                    {p.text}
                    <CloseIcon size={14} strokeWidth={2.4} />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

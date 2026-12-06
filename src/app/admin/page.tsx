import Link from "next/link";
import { headers } from "next/headers";
import { updateMembers, updateStartDate } from "../actions";
import { proposeRule, updateRule } from "../rule-actions";
import { ChevronIcon } from "@/components/icons";
import { Button, Card, NotLoggedIn, PageHeader } from "@/components/ui";
import { currentMember, loadState } from "@/lib/data";
import { TONE_LABEL } from "@/lib/mood";

// Stored values: 0 sachlich, 1 frech, 2 derb, 3 freundlich (added later, hence the odd number)
const ROAST_LEVELS: [number | "auto", string][] = [
  ["auto", "Bot: automatisch"],
  [3, "Bot: freundlich"],
  [0, "Bot: sachlich"],
  [1, "Bot: frech"],
  [2, "Bot: derb"],
];

export default async function Admin() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  if (!me.is_admin) return <Card title="Verwaltung"><p className="text-sm">Nur für Admins.</p></Card>;
  const s = await loadState();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  return (
    <>
      <div>
        <Link href="/konto" className="inline-flex h-10 items-center gap-1 text-[15px] font-medium text-brand">
          <span className="rotate-180"><ChevronIcon size={16} strokeWidth={2} /></span>Konto
        </Link>
        <PageHeader title="Verwaltung" />
      </div>
      <Card title="Mitbewohner">
        <p className="mb-3 text-sm text-muted">
          Reihenfolge = Rotation: Wer oben steht, startet mit Küche, dann Flur, Bad, Müll, Pfand.
          Namen tragen alle beim ersten Öffnen ihres Links selbst ein; hier kannst du sie korrigieren.
        </p>
        <form action={updateMembers} className="space-y-3">
          {s.members.map((m, i) => (
            <div key={m.id} className="rounded-md border border-line p-3">
              <div className="flex gap-2">
                <span className="pt-2 text-sm text-muted">{i + 1}.</span>
                <input
                  name={`name_${m.id}`}
                  defaultValue={m.name}
                  className="min-w-0 flex-1 rounded-md border border-[#d4d2cd] p-2"
                />
                <select
                  name={`roast_${m.id}`}
                  defaultValue={m.tone_auto ? "auto" : m.roast_level}
                  className="w-36 shrink-0 rounded-md border border-[#d4d2cd] p-2 text-sm"
                >
                  {ROAST_LEVELS.map(([level, label]) => (
                    <option key={level} value={level}>{label}</option>
                  ))}
                </select>
              </div>
              <p className="mt-1.5 text-xs text-muted">
                Bot-Laune gerade: {TONE_LABEL[s.mood(m.id).reminderTone]}
                {s.mood(m.id).reason && ` (${s.mood(m.id).reason})`}
                {s.mood(m.id).pillory && " · auf der Schandliste"}
                {" "}· Schlampen {s.mood(m.id).slack} · Pöbeln {s.mood(m.id).insult}
              </p>
              <input
                name={`phone_${m.id}`}
                type="tel"
                defaultValue={m.phone ? `+${m.phone}` : ""}
                placeholder="WhatsApp-Nummer, z. B. 0151 …"
                className="mt-2 w-full rounded-md border border-[#d4d2cd] p-2 text-sm"
              />
              <div className="mt-2 break-all text-xs text-muted">
                Login-Link: <code>{origin}/login/{m.login_token}</code>
              </div>
            </div>
          ))}
          <Button>Speichern</Button>
        </form>
      </Card>

      <Card title="Regeln">
        <p className="mb-3 text-sm text-muted">
          Hier änderst du geltende Regeln. Neue Regeln sind Vorschläge (auch deine): Sie gelten erst, wenn jemand anderes unter
          „Regeln“ zustimmt.
        </p>
        <div className="space-y-3">
          {s.rules.filter((r) => r.status === "active").map((r) => (
            <form key={r.id} action={updateRule} className={`space-y-2 rounded-md border p-3 ${r.active ? "border-line" : "border-line opacity-60"}`}>
              <input type="hidden" name="ruleId" value={r.id} />
              <input name="title" required defaultValue={r.title} className="w-full rounded-md border border-[#d4d2cd] p-2 text-sm font-medium" />
              <textarea name="description" rows={2} defaultValue={r.description ?? ""} placeholder="Genauer erklärt (für alle und den Bot)" className="w-full rounded-md border border-[#d4d2cd] p-2 text-sm" />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <input name="fine" inputMode="decimal" defaultValue={(r.fine_cents / 100).toFixed(2).replace(".", ",")} className="w-20 rounded-md border border-[#d4d2cd] p-2" />
                <span className="text-muted">€</span>
                <select name="reporters" defaultValue={r.reporters} className="rounded-md border border-[#d4d2cd] p-2">
                  <option value="all">Melden: alle</option>
                  <option value="kueche">Melden: nur Küchendienst</option>
                </select>
                <label className="flex items-center gap-1.5 text-stone-600">
                  <input type="checkbox" name="active" defaultChecked={r.active} /> aktiv
                </label>
                <Button variant="secondary">Speichern</Button>
              </div>
            </form>
          ))}
          <form action={proposeRule} className="space-y-2 rounded-md border border-dashed border-[#d4d2cd] p-3">
            <input name="title" required placeholder="Neue Regel, z. B. Geschirr über Nacht stehen lassen" className="w-full rounded-md border border-[#d4d2cd] p-2 text-sm" />
            <textarea name="description" rows={2} placeholder="Genauer erklärt (optional)" className="w-full rounded-md border border-[#d4d2cd] p-2 text-sm" />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <input name="fine" inputMode="decimal" placeholder="Strafe" className="w-20 rounded-md border border-[#d4d2cd] p-2" />
              <span className="text-muted">€</span>
              <select name="reporters" defaultValue="all" className="rounded-md border border-[#d4d2cd] p-2">
                <option value="all">Melden: alle</option>
                <option value="kueche">Melden: nur Küchendienst</option>
              </select>
              <Button>Regel vorschlagen</Button>
            </div>
          </form>
        </div>
      </Card>

      <Card title="WhatsApp-Bot">
        <Link href="/admin/whatsapp" className="text-sm underline">Status und Kopplung</Link>
      </Card>

      <Card title="Start">
        <form action={updateStartDate} className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            name="startDate"
            defaultValue={s.settings.start_date}
            className="rounded-md border border-[#d4d2cd] p-2"
          />
          <Button>Speichern</Button>
        </form>
        <p className="mt-2 text-xs text-muted">
          Muss ein Montag sein. Nur vor dem Start ändern: Der Plan wird dabei komplett neu berechnet.
        </p>
      </Card>
    </>
  );
}

import Link from "next/link";
import { headers } from "next/headers";
import { updateMembers, updateStartDate } from "../actions";
import { Button, Card, NotLoggedIn } from "@/components/ui";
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
      <Card title="Mitbewohner">
        <p className="mb-3 text-sm text-stone-500">
          Reihenfolge = Rotation: Wer oben steht, startet mit Küche, dann Flur, Bad, Müll, Pfand.
          Namen tragen alle beim ersten Öffnen ihres Links selbst ein; hier kannst du sie korrigieren.
        </p>
        <form action={updateMembers} className="space-y-3">
          {s.members.map((m, i) => (
            <div key={m.id} className="rounded-md border border-stone-200 p-3">
              <div className="flex gap-2">
                <span className="pt-2 text-sm text-stone-500">{i + 1}.</span>
                <input
                  name={`name_${m.id}`}
                  defaultValue={m.name}
                  className="min-w-0 flex-1 rounded-md border border-stone-300 p-2"
                />
                <select
                  name={`roast_${m.id}`}
                  defaultValue={m.tone_auto ? "auto" : m.roast_level}
                  className="w-36 shrink-0 rounded-md border border-stone-300 p-2 text-sm"
                >
                  {ROAST_LEVELS.map(([level, label]) => (
                    <option key={level} value={level}>{label}</option>
                  ))}
                </select>
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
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
                className="mt-2 w-full rounded-md border border-stone-300 p-2 text-sm"
              />
              <div className="mt-2 break-all text-xs text-stone-500">
                Login-Link: <code>{origin}/login/{m.login_token}</code>
              </div>
            </div>
          ))}
          <Button>Speichern</Button>
        </form>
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
            className="rounded-md border border-stone-300 p-2"
          />
          <Button>Speichern</Button>
        </form>
        <p className="mt-2 text-xs text-stone-500">
          Muss ein Montag sein. Nur vor dem Start ändern: Der Plan wird dabei komplett neu berechnet.
        </p>
      </Card>
    </>
  );
}

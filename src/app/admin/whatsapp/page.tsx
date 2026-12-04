import Link from "next/link";
import QRCode from "qrcode";
import { AutoRefresh } from "@/components/auto-refresh";
import { Card, NotLoggedIn } from "@/components/ui";
import { currentMember } from "@/lib/data";
import { db } from "@/lib/db";

type BotStatus = { qr: string | null; connected: boolean; updated_at: string };

/** The bot refreshes its QR code about every 20 s; older ones no longer work. */
function isFresh(updatedAt: string) {
  return Date.now() - new Date(updatedAt).getTime() < 60_000;
}

export default async function WhatsAppPage() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  if (!me.is_admin) return <Card title="Verwaltung"><p className="text-sm">Nur für Admins.</p></Card>;

  const { data } = await db().from("bot_status").select("*").eq("id", 1).single();
  const status = data as BotStatus;
  const fresh = isFresh(status.updated_at);
  const svg = status.qr && fresh ? await QRCode.toString(status.qr, { type: "svg", margin: 1 }) : null;

  return (
    <>
      <AutoRefresh seconds={3} />
      <div>
        <Link href="/admin" className="text-sm text-stone-500 hover:text-stone-800">‹ Verwaltung</Link>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">WhatsApp-Bot</h1>
      </div>

      <Card title="Status">
        {status.connected ? (
          <p className="text-sm">Verbunden. Der Bot ist mit WhatsApp gekoppelt.</p>
        ) : svg ? (
          <div className="space-y-3">
            <div className="mx-auto w-64" dangerouslySetInnerHTML={{ __html: svg }} />
            <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
              <li>Auf dem Bot-Handy WhatsApp Business öffnen.</li>
              <li>Menü → Verknüpfte Geräte → Gerät hinzufügen.</li>
              <li>Diesen Code scannen. Er erneuert sich automatisch.</li>
            </ol>
          </div>
        ) : (
          <p className="text-sm text-stone-600">Nicht verbunden. Warte auf einen neuen Code vom Bot …</p>
        )}
      </Card>
    </>
  );
}

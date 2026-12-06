import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { FrownIcon, InfoIcon, NeutralIcon, SmileIcon } from "@/components/icons";
import { ProfileForm } from "@/components/profile-form";
import { HintSheet, KitchenSheet, ShoppingSheet, ViolationSheet } from "@/components/quick-actions";
import { TaskRow } from "@/components/task-row";
import { Avatar, NotLoggedIn, PageHeader, SectionTitle } from "@/components/ui";
import { buildActivity } from "@/lib/activity";
import { currentMember, loadState } from "@/lib/data";
import type { Task } from "@/lib/db";
import { formatDate, periodStart } from "@/lib/rules";
import { recentShoppingItems, shoppingPresets } from "@/lib/shopping";

// How the bot feels about you, in plain words (tone codes: 3 friendly, 0 neutral, 1 cheeky, 2 rude)
const MOOD = {
  3: { text: "gut gelaunt", Icon: SmileIcon, color: "text-brand" },
  0: { text: "sachlich drauf", Icon: NeutralIcon, color: "text-muted" },
  1: { text: "genervt", Icon: FrownIcon, color: "text-warn" },
  2: { text: "richtig sauer", Icon: FrownIcon, color: "text-danger" },
} as const;

export default async function Home() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;

  // First visit: everyone starts as "Person N" and names themselves.
  if (/^Person \d+$/.test(me.name)) {
    return (
      <>
        <PageHeader title="Willkommen" sub="Wie heißt du? So erscheinst du im Putzplan und beim Bot." />
        <div className="rounded-2xl border border-line bg-white p-4">
          <ProfileForm me={me} firstVisit />
        </div>
      </>
    );
  }

  const [s, shopping, presets] = await Promise.all([loadState(), recentShoppingItems(), shoppingPresets()]);

  /** Scheduled tasks of the current period, anything overdue, and hints. */
  const isActive = (t: Task) => t.created_by !== null || t.period_index === s.period || new Date(t.due_at) < s.now;
  const myOpen = s.tasks.filter((t) => t.assignee_id === me.id && !t.done_at && isActive(t));
  const myDuty = s.duties.find((d) => s.dutyHolder(d.key, s.period)?.id === me.id);
  const iAmAway = s.absentIds(s.period).has(me.id);
  const iAmKitchen = myDuty?.key === "kueche" && !s.preview;
  const mood = MOOD[s.mood(me.id).reminderTone as keyof typeof MOOD] ?? MOOD[0];
  const reason = s.mood(me.id).reason;
  const today = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: "long" }).format(
    s.now,
  );
  const feed = buildActivity(s, shopping, 4);

  return (
    <>
      <PageHeader
        title="Heute"
        sub={today}
        right={
          <Link href="/konto#profil" aria-label="Profil und Einstellungen" className="mt-1 rounded-full focus-visible:outline-2 focus-visible:outline-brand">
            <Avatar name={me.name} size={44} />
          </Link>
        }
      />

      {s.preview && (
        <div className="flex gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 text-[15px] text-body">
          <span className="mt-0.5 shrink-0 text-brand"><InfoIcon /></span>
          <span>
            Vorschau: Der Putzplan startet am {formatDate(periodStart(s.settings, s.period))} Bis dahin kann noch nichts abgehakt
            werden.
          </span>
        </div>
      )}

      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-3.5 py-2.5 text-[15px] text-body">
        <span className={mood.color}><mood.Icon /></span>
        <span>
          Der Bot ist <strong className="font-semibold text-ink">{mood.text}</strong> mit dir
          {reason && <span className="text-muted"> {reason}</span>}
        </span>
      </div>

      <section>
        <SectionTitle aside={myDuty ? `Dienst: ${myDuty.name}` : iAmAway ? "Abwesend" : undefined}>Deine Aufgaben</SectionTitle>
        <div className="overflow-hidden rounded-2xl border border-line bg-white">
          {myOpen.length === 0 ? (
            <p className="px-4 py-4 text-[15px] text-muted">
              {iAmAway ? "Du bist in dieser Periode abwesend eingetragen." : "Alles erledigt. Nichts offen für dich."}
            </p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {myOpen.map((t) => (
                <TaskRow key={t.id} s={s} task={t} showButton />
              ))}
            </ul>
          )}
          {iAmKitchen && <KitchenSheet s={s} me={me} />}
        </div>
      </section>

      <div className="grid grid-cols-3 gap-2">
        <ShoppingSheet s={s} presets={presets} />
        <HintSheet s={s} />
        <ViolationSheet s={s} me={me} />
      </div>

      <section>
        <SectionTitle aside={<Link href="/plan?ansicht=verlauf" className="font-medium text-brand">Alles ansehen</Link>}>
          Neu in der WG
        </SectionTitle>
        <div className="px-1">
          <ActivityList items={feed} now={s.now} />
        </div>
      </section>
    </>
  );
}

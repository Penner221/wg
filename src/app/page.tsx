import { completeTask, sendDutyHint, sendKitchenHint } from "./actions";
import { Button, Card, NotLoggedIn } from "@/components/ui";
import { currentMember, hintLockReason, loadState } from "@/lib/data";
import type { Task } from "@/lib/db";
import { daysAgo, euro, formatDate, formatDeadline, periodStart } from "@/lib/rules";

export default async function Home() {
  const me = await currentMember();
  if (!me) return <NotLoggedIn />;
  const s = await loadState();

  if (s.period < 0) {
    return (
      <Card title={`Hallo ${me.name} 👋`}>
        <p>Der Putzplan startet am {formatDate(periodStart(s.settings, 0))}.</p>
        <p className="mt-2 text-sm text-stone-500">Deine erste Aufgabe siehst du dann hier.</p>
      </Card>
    );
  }

  const myDuty = s.duties.find((d) => s.dutyHolder(d.key, s.period)?.id === me.id);
  const myOpen = s.tasks.filter((t) => t.assignee_id === me.id && !t.done_at && isActive(t));
  const iAmKitchen = myDuty?.key === "kueche";
  const openHints = s.tasks.filter((t) => t.created_by && !t.done_at);
  const pStart = periodStart(s.settings, s.period);
  const pEnd = new Date(periodStart(s.settings, s.period + 1).getTime() - 1);

  /** Show scheduled tasks of the current period and anything overdue or hinted. */
  function isActive(t: Task) {
    return t.created_by !== null || t.period_index === s.period || new Date(t.due_at) < s.now;
  }

  function TaskRow({ task, showButton }: { task: Task; showButton: boolean }) {
    const template = s.templateByKey.get(task.template_key)!;
    const fine = s.fine(task);
    const overdue = !task.done_at && new Date(task.due_at) < s.now;
    const from = task.created_by ? s.memberById.get(task.created_by)?.name : null;
    return (
      <li className={`flex items-center gap-3 rounded-xl p-3 ${overdue ? "bg-red-50" : "bg-stone-50"}`}>
        <div className="flex-1">
          <div className="font-medium">{template.name}</div>
          <div className={`text-sm ${overdue ? "text-red-700" : "text-stone-500"}`}>
            {overdue ? "Überfällig seit" : "Bis"} {formatDeadline(task.due_at)}
            {fine > 0 && <> · {euro(fine)} Strafe</>}
          </div>
          {from && <div className="text-xs text-stone-500">Hinweis von {from}{task.note ? `: „${task.note}“` : ""}</div>}
        </div>
        {showButton && (
          <form action={completeTask}>
            <input type="hidden" name="taskId" value={task.id} />
            <Button>Erledigt</Button>
          </form>
        )}
      </li>
    );
  }

  return (
    <>
      <Card
        title={
          <>
            Hallo {me.name} 👋
            <span className="block text-sm font-normal text-stone-500">
              Periode {s.period + 1}: {formatDate(pStart)} – {formatDate(pEnd)}
            </span>
          </>
        }
      >
        <p className="mb-3">
          Dein Dienst: <strong>{myDuty ? `${myDuty.emoji} ${myDuty.name}` : "–"}</strong>
        </p>
        {myOpen.length === 0 ? (
          <p className="rounded-xl bg-teal-50 p-3 text-teal-800">Gerade nichts offen. 👍</p>
        ) : (
          <ul className="space-y-2">
            {myOpen.map((t) => (
              <TaskRow key={t.id} task={t} showButton />
            ))}
          </ul>
        )}
      </Card>

      <Card title="Hinweis schicken">
        <div className="flex flex-wrap gap-2">
          {[
            ["muell_hint", "🗑️ Müll ist voll"],
            ["pfand_hint", "🍾 Pfand ist voll"],
            ["kueche_hint", "🍳 Küche unaufgeräumt"],
          ].map(([key, label]) => {
            const lock = hintLockReason(s, key);
            return (
              <form key={key} action={sendDutyHint} title={lock ?? ""}>
                <input type="hidden" name="templateKey" value={key} />
                <Button variant="secondary" disabled={!!lock}>{label}</Button>
              </form>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-stone-500">Geht an die Person, die gerade den Dienst hat. Frist: 24 h.</p>
      </Card>

      {iAmKitchen && (
        <Card title="🍳 Küchen-Hinweis">
          <form action={sendKitchenHint} className="space-y-2">
            <select name="target" className="w-full rounded-xl border border-stone-300 p-2">
              <option value="all">An alle (ohne Strafe)</option>
              {s.members
                .filter((m) => m.id !== me.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>An {m.name} (24 h, sonst Strafe)</option>
                ))}
            </select>
            <input
              name="note"
              placeholder="z. B. Deine Pfanne steht seit 3 Tagen rum"
              className="w-full rounded-xl border border-stone-300 p-2"
            />
            <Button>Senden</Button>
          </form>
        </Card>
      )}

      {s.broadcasts.length > 0 && (
        <Card title="📢 Durchsagen aus der Küche">
          <ul className="space-y-1 text-sm">
            {s.broadcasts.map((b) => (
              <li key={b.id}>
                <span className="text-stone-500">{formatDate(b.created_at, true)} · {b.payload.from}:</span>{" "}
                {b.payload.text}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {openHints.length > 0 && (
        <Card title="Offene Hinweise">
          <ul className="space-y-2">
            {openHints.map((t) => (
              <li key={t.id}>
                <div className="mb-1 text-sm font-medium">{s.memberById.get(t.assignee_id)?.name}</div>
                <ul>
                  <TaskRow task={t} showButton={false} />
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Wer macht was">
        <ul className="divide-y divide-stone-100">
          {s.duties.map((d) => {
            const holder = s.dutyHolder(d.key, s.period);
            const next = s.dutyHolder(d.key, s.period + 1);
            const dutyTasks = s.tasks.filter(
              (t) => s.templateByKey.get(t.template_key)?.duty_key === d.key && t.created_by === null,
            );
            const current = dutyTasks.filter((t) => t.period_index === s.period);
            const lastDone = s.tasks
              .filter((t) => s.templateByKey.get(t.template_key)?.duty_key === d.key && t.done_at)
              .map((t) => t.done_at!)
              .sort()
              .at(-1);
            return (
              <li key={d.key} className="py-3">
                <div className="flex items-baseline justify-between">
                  <span className="font-medium">{d.emoji} {d.name}</span>
                  <span>{holder?.name}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1 text-xs">
                  {current.map((t) => {
                    const overdue = !t.done_at && new Date(t.due_at) < s.now;
                    const cls = t.done_at
                      ? "bg-teal-100 text-teal-800"
                      : overdue
                        ? "bg-red-100 text-red-800"
                        : "bg-stone-100 text-stone-600";
                    return (
                      <span key={t.id} className={`rounded-full px-2 py-0.5 ${cls}`}>
                        {t.done_at ? "✓ " : ""}
                        {s.templateByKey.get(t.template_key)!.name}
                        {t.slot === 1 ? " (Woche 2)" : ""}
                      </span>
                    );
                  })}
                </div>
                <div className="mt-1 text-xs text-stone-500">
                  Zuletzt erledigt: {lastDone ? daysAgo(lastDone, s.now) : "noch nie"} · Nächste Periode: {next?.name}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}

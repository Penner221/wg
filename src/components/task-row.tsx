import { completeTask } from "@/app/actions";
import { timeLeft } from "@/lib/activity";
import type { State } from "@/lib/data";
import type { Task } from "@/lib/db";
import { euro, formatDate } from "@/lib/rules";
import { CheckIcon } from "./icons";

/**
 * One task: a round check button on the left (only for the person who may tick it off),
 * the name, and how much time is left. Use inside a divided list.
 */
export function TaskRow({ s, task, showButton, showAssignee }: {
  s: State;
  task: Task;
  showButton?: boolean;
  showAssignee?: boolean;
}) {
  const template = s.templateByKey.get(task.template_key)!;
  const fine = s.fine(task);
  const from = task.created_by ? s.memberById.get(task.created_by)?.name : null;
  const who = showAssignee ? `${s.memberById.get(task.assignee_id)?.name} · ` : "";
  const waitingFor = s.blockedBy(task);
  const left = timeLeft(task.due_at, s.now);
  const deadline = formatDate(new Date(new Date(task.due_at).getTime() - 1));
  const canTick = showButton && !task.done_at && !s.preview && !waitingFor;
  const title = `${who}${template.name}${task.slot === 1 ? " (Woche 2)" : ""}`;

  return (
    <li className="flex items-center gap-3.5 px-4 py-3.5">
      {canTick ? (
        <form action={completeTask} className="shrink-0">
          <input type="hidden" name="taskId" value={task.id} />
          <button
            type="submit"
            aria-label={`${template.name} als erledigt abhaken`}
            className="group flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-brand"
          >
            <span className="flex size-7 items-center justify-center rounded-full border-2 border-[#b9b6b0] text-transparent transition-colors group-hover:border-brand group-hover:text-brand group-active:bg-brand group-active:text-white">
              <CheckIcon size={16} strokeWidth={3} />
            </span>
          </button>
        </form>
      ) : task.done_at ? (
        <span className="flex size-11 shrink-0 items-center justify-center" aria-hidden="true">
          <span className="flex size-7 items-center justify-center rounded-full bg-brand text-white">
            <CheckIcon size={16} strokeWidth={3} />
          </span>
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className={`text-base font-medium ${task.done_at ? "text-muted line-through" : waitingFor ? "text-muted" : ""}`}>
          {title}
        </div>
        <div className={`mt-0.5 text-[13px] ${left.late && !task.done_at ? "font-medium text-danger" : "text-muted"}`}>
          {task.done_at
            ? `erledigt ${formatDate(task.done_at)}`
            : waitingFor
              ? `Wartet, bis ${s.memberById.get(waitingFor.assignee_id)?.name} das aus Periode ${waitingFor.period_index + 1} nachholt`
              : `${left.text} · bis ${deadline}`}
          {fine > 0 && !task.done_at && <> · Strafe {euro(fine)}</>}
        </div>
        {from && (
          <div className="mt-0.5 text-[13px] text-muted">
            Hinweis von {from}
            {task.note ? `: „${task.note}“` : ""}
          </div>
        )}
      </div>
    </li>
  );
}

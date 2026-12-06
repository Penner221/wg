import { completeTask } from "@/app/actions";
import { Button } from "@/components/ui";
import type { State } from "@/lib/data";
import type { Task } from "@/lib/db";
import { euro, formatDeadline } from "@/lib/rules";
import { isOverdue } from "@/lib/status";

/** A single task with deadline, current fine and an optional "done" button. Use inside a divided list. */
export function TaskRow({ s, task, showButton, showAssignee }: {
  s: State;
  task: Task;
  showButton?: boolean;
  showAssignee?: boolean;
}) {
  const template = s.templateByKey.get(task.template_key)!;
  const fine = s.fine(task);
  const overdue = isOverdue(s, task);
  const from = task.created_by ? s.memberById.get(task.created_by)?.name : null;
  const who = showAssignee ? `${s.memberById.get(task.assignee_id)?.name} · ` : "";
  const waitingFor = s.blockedBy(task);
  if (waitingFor) {
    return (
      <li className="py-2.5">
        <div className="text-sm font-medium text-stone-400">
          {who}
          {template.name}
          {task.slot === 1 ? " (Woche 2)" : ""}
        </div>
        <div className="text-xs text-stone-500">
          Wartet: {s.memberById.get(waitingFor.assignee_id)?.name} muss das aus Periode {waitingFor.period_index + 1} erst
          nachholen
        </div>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className={`text-sm font-medium ${task.done_at ? "text-stone-400 line-through" : ""}`}>
          {who}
          {template.name}
          {task.slot === 1 ? " (Woche 2)" : ""}
        </div>
        <div className={`text-xs ${overdue ? "text-red-700" : "text-stone-500"}`}>
          {task.done_at
            ? "Erledigt"
            : `${overdue ? "Überfällig seit" : "Fällig"} ${formatDeadline(task.due_at)}`}
          {fine > 0 && <> · Strafe {euro(fine)}</>}
        </div>
        {from && (
          <div className="text-xs text-stone-500">
            Hinweis von {from}
            {task.note ? `: „${task.note}“` : ""}
          </div>
        )}
      </div>
      {showButton && !task.done_at && !s.preview && (
        <form action={completeTask}>
          <input type="hidden" name="taskId" value={task.id} />
          <Button>Erledigt</Button>
        </form>
      )}
    </li>
  );
}

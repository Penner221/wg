import { completeTask } from "@/app/actions";
import { Button } from "@/components/ui";
import type { State } from "@/lib/data";
import type { Task } from "@/lib/db";
import { euro, formatDeadline } from "@/lib/rules";
import { isOverdue } from "@/lib/status";

/** A single task with deadline, current fine and an optional "done" button. */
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
  const who = showAssignee ? `${s.memberById.get(task.assignee_id)?.name}: ` : "";
  const tone = task.done_at ? "bg-teal-50" : overdue ? "bg-red-50" : "bg-stone-50";
  return (
    <li className={`flex items-center gap-3 rounded-xl p-3 ${tone}`}>
      <div className="min-w-0 flex-1">
        <div className="font-medium">
          {task.done_at && "✓ "}
          {who}
          {template.name}
          {task.slot === 1 ? " (Woche 2)" : ""}
        </div>
        <div className={`text-sm ${overdue ? "text-red-700" : "text-stone-500"}`}>
          {task.done_at
            ? `erledigt`
            : `${overdue ? "Überfällig seit" : "Bis"} ${formatDeadline(task.due_at)}`}
          {fine > 0 && <> · {euro(fine)}</>}
        </div>
        {from && (
          <div className="text-xs text-stone-500">
            Hinweis von {from}
            {task.note ? `: „${task.note}“` : ""}
          </div>
        )}
      </div>
      {showButton && !task.done_at && (
        <form action={completeTask}>
          <input type="hidden" name="taskId" value={task.id} />
          <Button>Erledigt</Button>
        </form>
      )}
    </li>
  );
}

import { COPY } from "../copy";
import { formatDay } from "../format";
import type { HubTask } from "./hubModel";

type Props = { tasks: HubTask[]; done: string[] };

export function TodoList({ tasks, done }: Props) {
  return (
    <>
      {tasks.length ? (
        <ul className="hub-todo">
          {tasks.map((task) => (
            <li key={task.uid}>
              <span className="hub-check" aria-hidden="true" />
              <span className="hub-what">{task.summary}</span>
              {task.due ? <span className="hub-due" data-overdue={task.overdue || undefined}>{formatDay(task.due)}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{COPY.hubNoTasks}</p>
      )}
      {done.length ? (
        <details className="hub-done">
          <summary>{COPY.hubTasksDone} {done.length}</summary>
          <ul className="hub-todo">
            {done.map((summary, index) => (
              <li key={`${index}/${summary}`}>
                <span className="hub-check" data-done="true" aria-hidden="true" />
                <span className="hub-what">{summary}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

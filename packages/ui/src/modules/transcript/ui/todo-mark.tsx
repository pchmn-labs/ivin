import type { Todo } from "@ivin/contracts/transcript"
import { Text } from "../../../core/components/text/text.tsx"
import { isDone } from "../rules/todo-outline.ts"
import "./todo-list.css"

const SPOKEN: Record<Todo["status"], string> = {
  pending: "To do",
  in_progress: "In progress",
  completed: "Done",
  cancelled: "Cancelled",
}

// Every mark is always drawn and CSS shows the right one, so a change of status moves from one to the other.
export function TodoMark({ status }: { status: Todo["status"] }) {
  return (
    <>
      <svg className="iv-todo-mark" viewBox="0 0 14 14" data-status={status} aria-hidden="true">
        <circle cx="7" cy="7" r="5.5" />
        <circle className="iv-todo-mark__dot" cx="7" cy="7" r="2.5" />
        <path className="iv-todo-mark__check" pathLength={1} d="M4.6 7.1l1.7 1.7l3.1-3.5" />
        <path className="iv-todo-mark__dash" d="M4.8 7h4.4" />
      </svg>
      <Text visuallyHidden>{SPOKEN[status]}: </Text>
    </>
  )
}

export function TodoProgress({ todos, paused }: { todos: ReadonlyArray<Todo>; paused: boolean }) {
  const share = todos.filter(isDone).length / todos.length
  return (
    <svg
      className="iv-todo-progress"
      viewBox="0 0 14 14"
      data-paused={paused || undefined}
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="5" strokeOpacity={0.25} />
      <circle
        className="iv-todo-progress__done"
        cx="7"
        cy="7"
        r="5"
        pathLength={1}
        strokeDashoffset={1 - share}
        transform="rotate(-90 7 7)"
      />
    </svg>
  )
}

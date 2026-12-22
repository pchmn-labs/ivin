import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Todo } from "@ivin/contracts/transcript"
import { Icon, IconButton } from "@ivin/kit"
import { Exit } from "effect"
import { useRef, useState, type ReactNode, type Ref } from "react"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { closeTodoListAtom } from "../../session/atoms/close-todo-list.ts"
import { foldOf, setFoldAtom } from "../atoms/folds.ts"
import { todoCount, todosLeft, todosLeftLabel } from "../rules/todo-outline.ts"
import { TodoMark, TodoProgress } from "./todo-mark.tsx"
import "./todo-list.css"

// One line that names where the list is at, and opens it.
function TodoList({
  todos,
  title,
  paused,
  open,
  instant,
  boxed = false,
  onToggle,
  close,
  ref,
}: {
  todos: ReadonlyArray<Todo>
  title: string
  paused: boolean
  open: boolean
  instant: boolean
  boxed?: boolean
  onToggle: (byKey: boolean) => void
  close?: ReactNode
  ref?: Ref<HTMLDivElement>
}) {
  return (
    <div
      ref={ref}
      className="iv-todo-list"
      role="group"
      aria-label="To-do list"
      data-testid="todo-list"
      data-boxed={boxed || undefined}
      data-instant={instant || undefined}
    >
      <div className="iv-todo-list__head">
        <button
          type="button"
          className="iv-todo-list__line"
          aria-expanded={open}
          // A click made with Enter or Space has no detail.
          onClick={(event) => onToggle(event.detail === 0)}
        >
          <TodoProgress todos={todos} paused={paused} />
          <span className="iv-todo-list__title" data-quiet={paused || undefined}>
            {title}
          </span>
          <span className="iv-todo-list__count">{todoCount(todos)}</span>
          <span className="iv-todo-list__chevron">
            <Icon name="chevron-right" size={12} />
          </span>
        </button>
        {close}
      </div>
      <div className="iv-todo-list__fold" data-open={open || undefined} inert={!open}>
        <div className="iv-todo-list__body">
          <ul className="iv-todo-list__rows">
            {todos.map((todo) => (
              <li key={todo.id} className="iv-todo-list__row" data-status={todo.status}>
                <TodoMark status={todo.status} />
                <span className="iv-todo-list__text">{todo.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

const useListFold = (sessionId: string, key: string) => {
  const open = useAtomValue(foldOf(sessionId)(key)) ?? false
  const setFold = useAtomSet(setFoldAtom)
  const [instant, setInstant] = useState(false)
  const toggle = (byKey: boolean) => {
    setInstant(byKey)
    setFold({ sessionId, key, open: !open })
  }
  return { open, instant, toggle }
}

// No to-do is in progress once the agent stopped.
const paused = (todos: ReadonlyArray<Todo>) =>
  todos.map((todo) =>
    todo.status === "in_progress" ? { ...todo, status: "pending" as const } : todo,
  )

// Under an ended turn that left to-dos unfinished.
export function TodosLeft({
  sessionId,
  toolCallId,
  todos,
}: {
  sessionId: string
  toolCallId: string
  todos: ReadonlyArray<Todo>
}) {
  const fold = useListFold(sessionId, "todos-left")
  useCommandHandler("todo.toggle", () => fold.toggle(true))
  const box = useRef<HTMLDivElement>(null)
  const closeList = useAtomSet(closeTodoListAtom, { mode: "promiseExit" })
  const close = async () => {
    const button = document.activeElement
    const turnLine = box.current?.closest(".iv-turn")?.querySelector<HTMLElement>(".iv-turn__line")
    const exit = await closeList({ sessionId, toolCallId })
    if (Exit.isSuccess(exit)) {
      // The button leaves with the list, and would take the keyboard's place with it.
      if (document.activeElement === button || document.activeElement === document.body)
        turnLine?.focus()
    } else notify({ message: "Could not close the to-do list. Try again." })
  }
  return (
    <TodoList
      ref={box}
      todos={paused(todos)}
      title={todosLeftLabel(todos)}
      paused
      open={fold.open}
      instant={fold.instant}
      onToggle={fold.toggle}
      close={
        <IconButton icon="x" label="Close the to-do list" size="sm" onClick={() => void close()} />
      }
    />
  )
}

// At the top of a subagent's task view, while it works or when it left to-dos unfinished.
export function SubagentTodos({
  sessionId,
  taskId,
  todos,
  running,
}: {
  sessionId: string
  taskId: string
  todos: ReadonlyArray<Todo>
  running: boolean
}) {
  const fold = useListFold(sessionId, `todos:${taskId}`)
  if (todos.length === 0 || (!running && todosLeft(todos) === 0)) return null
  const current = todos.find((todo) => todo.status === "in_progress")
  const title =
    todosLeft(todos) === 0
      ? "All to-dos done"
      : running && !fold.open && current
        ? current.text
        : todosLeftLabel(todos)
  return (
    <TodoList
      todos={running ? todos : paused(todos)}
      title={title}
      paused={!running}
      open={fold.open}
      instant={fold.instant}
      boxed
      onToggle={fold.toggle}
    />
  )
}

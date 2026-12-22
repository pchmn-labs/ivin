// PROTOTYPE for #870, throwaway. What the variants share: marks, rows, the foldable area.
import { Icon, IconButton, Text, useCommandHandler, useKeyHint } from "@ivin/plugin-api/ui"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { type Status, type Todo, closeList, isDone } from "./todos.ts"

const SPOKEN: Record<Status, string> = {
  pending: "To do",
  in_progress: "In progress",
  completed: "Done",
  cancelled: "Cancelled",
}

// Every mark is always there and CSS shows the right one, so a status change can move from one to the other.
export function Glyph({ status }: { status: Status }) {
  return (
    <svg className="todo-glyph" viewBox="0 0 14 14" data-status={status} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7" cy="7" r="5.5" />
      <circle className="todo-glyph__dot" cx="7" cy="7" r="2.5" fill="currentColor" stroke="none" />
      <path className="todo-glyph__check" pathLength={1} d="M4.6 7.1l1.7 1.7l3.1-3.5" />
      <path className="todo-glyph__dash" d="M4.8 7h4.4" />
    </svg>
  )
}

export function Progress({ todos, paused }: { todos: readonly Todo[]; paused: boolean }) {
  const share = todos.filter(isDone).length / todos.length
  return (
    <svg className="todo-glyph todo-ring" viewBox="0 0 14 14" data-paused={paused || undefined} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="7" cy="7" r="5" strokeOpacity={0.25} />
      <circle className="todo-ring__done" cx="7" cy="7" r="5" pathLength={1} strokeDashoffset={1 - share} transform="rotate(-90 7 7)" />
    </svg>
  )
}

export function Rows({ todos }: { todos: readonly Todo[] }) {
  return (
    <ul className="todo-list">
      {todos.map((todo) => (
        <li key={todo.text} className="todo-row" data-status={todo.status}>
          <Glyph status={todo.status} />
          <Text visuallyHidden>{SPOKEN[todo.status]}:</Text>
          <span className="todo-text">{todo.text}</span>
        </li>
      ))}
    </ul>
  )
}

export function ScrollBox({ className, todos }: { className: string; todos: readonly Todo[] }) {
  const box = useRef<HTMLDivElement>(null)
  const mark = () => {
    const el = box.current
    if (el === null) return
    el.toggleAttribute("data-above", el.scrollTop > 1)
    el.toggleAttribute("data-below", el.scrollTop + el.clientHeight < el.scrollHeight - 1)
  }
  useEffect(() => {
    const el = box.current!
    const row = el.querySelector<HTMLElement>('.todo-row[data-status="in_progress"]')
    if (row) el.scrollTop = row.offsetTop - 48
    mark()
    const observer = new ResizeObserver(mark)
    observer.observe(el)
    return () => observer.disconnect()
  }, [todos])
  return (
    <div className={`todo-scroll ${className}`} ref={box} onScroll={mark}>
      <Rows todos={todos} />
    </div>
  )
}

export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className="todo-fold" data-open={open || undefined} inert={!open}>
      <div>{children}</div>
    </div>
  )
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <span className="todo-chevron" data-open={open || undefined}>
      <Icon name="chevron-right" size={12} />
    </span>
  )
}

export function CloseButton() {
  return <IconButton icon="x" label="Close the to-do list" size="sm" onClick={closeList} />
}

export const useToggleCommand = (run: () => void, shown: boolean) => {
  useCommandHandler("todo.toggle", run, shown)
  return useKeyHint("Show or hide the to-dos", "todo.toggle")
}

// `instant` turns the motion off when the toggle came from the keyboard.
export const useFold = (initial: boolean) => {
  const [state, set] = useState({ open: initial, instant: false })
  return {
    ...state,
    set: (open: boolean) => set({ open, instant: false }),
    byKey: () => set({ open: !state.open, instant: true }),
    // A click made with Enter or Space has no detail.
    byClick: (event: { detail: number }) => set({ open: !state.open, instant: event.detail === 0 }),
  }
}

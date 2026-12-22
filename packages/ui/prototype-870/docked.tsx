// PROTOTYPE for #870, throwaway. Docked: one line on the composer names the current to-do and unfolds.
import type { CSSProperties } from "react"
import { Chevron, CloseButton, Fold, Progress, ScrollBox, useFold, useToggleCommand } from "./parts.tsx"
import { type Todo, countOf, currentOf, leftOf, running, shownCase, useLeaving, useTodos } from "./todos.ts"

// The approval sheet above takes this much of the height.
const TAKEN = (shownCase === "approval" ? { "--todo-taken": "190px" } : {}) as CSSProperties

export function Sheet({
  todos,
  fold,
  className,
  paused = false,
  leaving = false,
  hint,
}: {
  todos: readonly Todo[]
  fold: ReturnType<typeof useFold>
  className: string
  paused?: boolean
  leaving?: boolean
  hint?: string
}) {
  const title = fold.open
    ? "To-dos"
    : paused
      ? leftOf(todos)
      : (currentOf(todos)?.text ?? "All to-dos done")
  return (
    <div className={className} style={TAKEN} data-tone="neutral" data-instant={fold.instant || undefined} data-leaving={leaving || undefined} role="group" aria-label="To-do list" data-testid="todo-list">
      <div className="todo-sheet__head">
        <button type="button" className="todo-sheet__toggle" aria-expanded={fold.open} title={hint} data-testid="todo-toggle" onClick={fold.byClick}>
          <Progress todos={todos} paused={paused} />
          <span key={title} className="todo-sheet__title" data-quiet={paused || undefined}>
            {title}
          </span>
          <span className="todo-count">{countOf(todos)}</span>
          <Chevron open={fold.open} />
        </button>
        {paused && <CloseButton />}
      </div>
      <Fold open={fold.open}>
        <ScrollBox className="todo-sheet__body" todos={todos} />
      </Fold>
    </div>
  )
}

function Docked() {
  const { todos, leaving } = useLeaving(useTodos().todos)
  const fold = useFold(false)
  const hint = useToggleCommand(fold.byKey, todos.length > 0)
  if (todos.length === 0) return null
  return <Sheet className="iv-action-sheet todo-sheet" todos={todos} fold={fold} paused={!running} leaving={leaving} hint={hint} />
}

export function DockedSlot() {
  const { variant, run } = useTodos()
  return variant === "Docked" ? <Docked key={run} /> : null
}

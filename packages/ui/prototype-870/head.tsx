// PROTOTYPE for #870, throwaway. Head: one line at the top of the turn, which stays in view while the turn scrolls.
import { createPortal } from "react-dom"
import { Chevron, CloseButton, Fold, Progress, ScrollBox, useFold, useToggleCommand } from "./parts.tsx"
import { childOf, lastTurn, usePlaces } from "./places.ts"
import { countOf, currentOf, leftOf, useLeaving, useTodos } from "./todos.ts"

export function Head() {
  const state = useTodos()
  const { todos, leaving } = useLeaving(state.todos)
  const fold = useFold(false)
  const hint = useToggleCommand(fold.byKey, todos.length > 0)
  const place = usePlaces(() => {
    const turn = lastTurn()
    if (turn === undefined || todos.length === 0) return []
    const steps = childOf(turn, "iv-turn__steps")
    // An ended turn folds its steps, so the line then sits on its own under the turn's line.
    return steps !== null && !state.ended
      ? [{ key: "head", parent: steps, before: [...steps.children].find((child) => !child.matches(".todo-place")) ?? null }]
      : [{ key: "head", parent: turn, before: steps }]
  }).get("head")
  if (place === undefined || todos.length === 0) return null
  const title = fold.open ? "To-dos" : state.ended ? leftOf(todos) : (currentOf(todos)?.text ?? "All to-dos done")
  return createPortal(
    <div className="todo-head todo-enter" data-stuck={!state.ended || undefined} data-instant={fold.instant || undefined} data-leaving={leaving || undefined} role="group" aria-label="To-do list" data-testid="todo-list">
      <div className="todo-head__line">
        <button type="button" className="todo-line todo-line--current" aria-expanded={fold.open} title={hint} data-testid="todo-toggle" onClick={fold.byClick}>
          <Progress todos={todos} paused={state.ended} />
          <span key={title} className="todo-line__text" data-quiet={state.ended || undefined}>
            {title}
          </span>
          <span className="todo-count">{countOf(todos)}</span>
          <Chevron open={fold.open} />
        </button>
        {state.ended && <CloseButton />}
      </div>
      <Fold open={fold.open}>
        <ScrollBox className="todo-head__body" todos={todos} />
      </Fold>
    </div>,
    place,
  )
}

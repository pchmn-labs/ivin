// PROTOTYPE for #870, throwaway. Log: each update of the list is a line in the turn, where it happened.
import { useState } from "react"
import { createPortal } from "react-dom"
import { Chevron, Fold, Glyph, Progress, Rows, useFold, useToggleCommand } from "./parts.tsx"
import { childOf, lastTurn, stepOf, usePlaces } from "./places.ts"
import { type Todo, countOf, hasWork, isDone, listAt, useTodos } from "./todos.ts"

const SHOWN = 6

// The last one done, then what comes next.
const nearCurrent = (todos: readonly Todo[]) => {
  const next = todos.findIndex((todo) => !isDone(todo))
  const start = Math.min(Math.max(next - 1, 0), todos.length - SHOWN)
  return todos.slice(start, start + SHOWN)
}

function Update({ index, last }: { index: number; last: boolean }) {
  const list = listAt(index)
  const fold = useFold(last)
  const [wasLast, setWasLast] = useState(last)
  // Only the latest update stays unfolded.
  if (wasLast !== last) {
    setWasLast(last)
    if (fold.open !== last) fold.set(last)
  }
  const hint = useToggleCommand(fold.byKey, last)
  const [all, setAll] = useState(false)
  const long = list.length > SHOWN
  // Unfolded, the list itself says what was finished.
  const finished = fold.open ? undefined : list[index - 1]
  const together = index > 1 && !hasWork(index - 1)
  return (
    <div className="todo-update todo-enter" data-instant={fold.instant || undefined} role="group" aria-label="To-do list" data-testid={last ? "todo-list" : "todo-update"}>
      <button type="button" className="todo-line" aria-expanded={fold.open} title={last ? hint : undefined} data-testid={last ? "todo-toggle" : undefined} onClick={fold.byClick}>
        {finished === undefined ? <Progress todos={list} paused={!last} /> : <Glyph status={finished.status} />}
        <span className="todo-line__text">{(together && finished ? "2 to-dos done" : finished?.text) ?? (index === 0 ? `Planned ${list.length} to-dos` : `${countOf(list)} to-dos`)}</span>
        {finished !== undefined && <span className="todo-count">{countOf(list)}</span>}
        <Chevron open={fold.open} />
      </button>
      <Fold open={fold.open}>
        <Rows todos={long && !all ? nearCurrent(list) : list} />
        {long && (
          <button type="button" className="todo-more" onClick={() => setAll(!all)}>
            {all ? "Show less" : `Show all ${list.length}`}
          </button>
        )}
      </Fold>
    </div>
  )
}

export function Log() {
  const { done } = useTodos()
  const places = usePlaces(() => {
    const turn = lastTurn()
    const steps = turn && childOf(turn, "iv-turn__steps")
    if (!steps) return []
    return Array.from({ length: Math.max(done + 1, 0) }, (_, index) => {
      const step = stepOf(index)
      if (step !== null) return { key: `${index}`, parent: steps, before: step }
      return index === done && stepOf(index - 1) !== null ? { key: `${index}`, parent: steps, before: null } : null
    }).filter((place) => place !== null)
  })
  return [...places].map(([key, place]) =>
    createPortal(<Update index={Number(key)} last={Number(key) === done} />, place, key),
  )
}

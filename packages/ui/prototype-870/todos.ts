// PROTOTYPE for #870, throwaway. The fake to-dos of each case, and which variant shows them.
import { useEffect, useState } from "react"
import { stepsOf, withoutWork } from "./steps.ts"
import { type Case, type Variant, variantAt } from "./variants.ts"

export type Status = "pending" | "in_progress" | "completed" | "cancelled"
export interface Todo {
  readonly text: string
  readonly status: Status
}


export const at = (texts: readonly string[], done: number): Todo[] =>
  texts.map((text, i) => ({
    text,
    status: i < done ? "completed" : i === done ? "in_progress" : "pending",
  }))

export const SUBAGENT_TODOS = at(["Read the change", "Check the callers that pass null", "Check the test"], 1)

const query = new URLSearchParams(location.search)
export const shownCase = (query.get("case") ?? "working") as Case
export const running = shownCase !== "ended"

export const doneOf = (shown: Case) =>
  shown === "long" ? 8 : shown === "live" ? -1 : shown === "start" ? 0 : shown === "late" ? 1 : shown === "after" ? 5 : ["cancelled", "ended", "caught"].includes(shown) ? 3 : 2

const TEXTS = stepsOf(shownCase).map((step) => step.todo)

// The list as it was when `done` to-dos were done.
// Below 0, the agent has not made it yet.
export const listAt = (done: number): readonly Todo[] =>
  done < 0 ? [] : at(TEXTS, done).map((todo, i) =>
    shownCase === "cancelled" && i === 1 && done > 1
      ? { ...todo, status: "cancelled" }
      : !running && todo.status === "in_progress"
        ? { ...todo, status: "pending" }
        : todo,
  )

export const hasWork = (index: number) => !withoutWork(shownCase, index)

const seed = () => (shownCase === "subagent" ? [] : listAt(doneOf(shownCase)))

interface State {
  readonly variant: Variant
  // The list shown as the current one; empty once finished or closed.
  readonly todos: readonly Todo[]
  // How far the turn on screen went, kept after the list has left.
  readonly done: number
  readonly ended: boolean
  // Changes on each switch or replay, to mount the variant again.
  readonly run: number
}
let state: State = { variant: variantAt(query.get("v")), todos: seed(), done: doneOf(shownCase), ended: !running, run: 0 }
const listeners = new Set<(next: State) => void>()
const update = (change: Partial<State>) => {
  state = { ...state, ...change }
  for (const listener of listeners) listener(state)
}

export const setDone = (done: number) => update({ done, todos: listAt(done) })
export const endTurn = () => update({ ended: true, todos: [] })

addEventListener("message", (event: MessageEvent<{ v?: string }>) => {
  if (event.origin !== location.origin || event.data.v === undefined) return
  update({
    variant: variantAt(event.data.v),
    ...(shownCase === "live" ? {} : { todos: seed() }),
    run: state.run + 1,
  })
})

export const closeList = () => update({ todos: [] })

export const useTodos = () => {
  const [value, set] = useState(state)
  useEffect(() => {
    set(state)
    listeners.add(set)
    return () => void listeners.delete(set)
  }, [])
  return value
}

// Keeps the last list while it fades out.
export const useLeaving = (todos: readonly Todo[]) => {
  const [kept, setKept] = useState(todos)
  if (todos.length > 0 && kept !== todos) setKept(todos)
  const leaving = todos.length === 0 && kept.length > 0
  useEffect(() => {
    if (!leaving) return
    const timeout = setTimeout(() => setKept([]), 150)
    return () => clearTimeout(timeout)
  }, [leaving])
  return { todos: todos.length > 0 ? todos : kept, leaving }
}

export const isDone = (todo: Todo) => todo.status === "completed" || todo.status === "cancelled"
export const countOf = (todos: readonly Todo[]) => `${todos.filter(isDone).length}/${todos.length}`
export const currentOf = (todos: readonly Todo[]) => todos.find((todo) => todo.status === "in_progress")
export const leftOf = (todos: readonly Todo[]) => {
  const left = todos.filter((todo) => !isDone(todo)).length
  return `${left} ${left === 1 ? "to-do" : "to-dos"} left`
}

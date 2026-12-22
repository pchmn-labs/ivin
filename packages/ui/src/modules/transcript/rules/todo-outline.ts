import type { Todo, TranscriptItem } from "@ivin/contracts/transcript"
import type { Step } from "./turns.ts"

type ToolCallItem = Extract<TranscriptItem, { type: "tool_call" }>

// A call that failed shows as any other call.
export const isTodoCall = (
  item: TranscriptItem,
): item is ToolCallItem & { readonly kind: "todo" } =>
  item.type === "tool_call" && item.kind === "todo" && item.status !== "error"

export const isDone = (todo: Todo) => todo.status === "completed" || todo.status === "cancelled"

export const todosLeft = (todos: ReadonlyArray<Todo>) =>
  todos.filter((todo) => !isDone(todo)).length

export const todosLeftLabel = (todos: ReadonlyArray<Todo>) => {
  const left = todosLeft(todos)
  return `${left} ${left === 1 ? "to-do" : "to-dos"} left`
}

export const todoCount = (todos: ReadonlyArray<Todo>) =>
  `${todos.length - todosLeft(todos)}/${todos.length}`

// The list as the agent left it at step `from`: the steps from there on were made with it.
export interface TodoVersion {
  readonly from: number
  readonly todos: ReadonlyArray<Todo>
}

// To-dos that share one heading, and the steps made for them.
export interface TodoGroup {
  // Where its first to-do is in the list.
  readonly start: number
  readonly todos: ReadonlyArray<Todo>
  readonly steps: ReadonlyArray<Step>
}

export interface TodoOutline {
  readonly todos: ReadonlyArray<Todo>
  readonly before: ReadonlyArray<Step>
  readonly groups: ReadonlyArray<TodoGroup>
  // Made once nothing was left to do.
  readonly after: ReadonlyArray<Step>
  // The to-do the agent works on; null once nothing is left.
  readonly currentId: string | null
}

const statusIn = (todos: ReadonlyArray<Todo> | undefined, id: string) =>
  todos?.find((todo) => todo.id === id)?.status

const newlyDone = (todos: ReadonlyArray<Todo>, before: ReadonlyArray<Todo> | undefined) =>
  todos.filter((todo) => {
    const was = statusIn(before, todo.id)
    return isDone(todo) && was !== "completed" && was !== "cancelled"
  })

// Agents check to-dos off late, or never mark them in progress: the steps then go to the one checked off next, or else to the first one left.
const workedOn = (versions: ReadonlyArray<TodoVersion>, index: number, last: string | null) => {
  const { todos } = versions[index]!
  const inProgress = todos.filter((todo) => todo.status === "in_progress")
  const started = inProgress.find(
    (todo) => statusIn(versions[index - 1]?.todos, todo.id) !== "in_progress",
  )
  const current = started ?? inProgress.find((todo) => todo.id === last) ?? inProgress[0]
  if (current) return current.id
  const next = versions[index + 1]
  const checked =
    next &&
    newlyDone(next.todos, todos).find(
      (todo) => todo.status === "completed" && statusIn(todos, todo.id),
    )
  return (checked ?? todos.find((todo) => !isDone(todo)))?.id ?? null
}

// Null when the turn's list is empty or was never made.
export const todoOutline = (
  steps: ReadonlyArray<Step>,
  all: ReadonlyArray<TodoVersion>,
): TodoOutline | null => {
  // Two versions with no step between them are one update.
  const versions = all.filter((version, index) => all[index + 1]?.from !== version.from)
  const todos = versions.at(-1)?.todos ?? []
  if (todos.length === 0) return null
  const before = steps.slice(0, versions[0]!.from)
  const after: Step[] = []
  const stepsOf = new Map<string, Step[]>(todos.map((todo) => [todo.id, []]))
  // The update that checked each to-do off; none for one done before the turn's first version.
  const doneAt = new Map<string, number>()
  let last: string | null = null
  let holder: Step[] = before
  versions.forEach((version, index) => {
    if (index > 0)
      for (const todo of newlyDone(version.todos, versions[index - 1]!.todos))
        doneAt.set(todo.id, index)
    const made = steps.slice(version.from, versions[index + 1]?.from)
    const id = workedOn(versions, index, last)
    last = id ?? last
    // Steps of a to-do the agent took off the list stay with the one before it.
    if (id !== null) holder = stepsOf.get(id) ?? holder
    if (id === null && index === versions.length - 1) after.push(...made)
    else holder.push(...made)
  })
  const groups: Array<{ start: number; todos: Todo[]; steps: ReadonlyArray<Step> }> = []
  todos.forEach((todo, start) => {
    const group = groups.at(-1)
    const made = stepsOf.get(todo.id)!
    const done = isDone(todo) ? doneAt.get(todo.id) : undefined
    const together = group && done !== undefined && doneAt.get(group.todos[0]!.id) === done
    if (
      group &&
      together &&
      isDone(group.todos[0]!) &&
      !(group.steps.length > 0 && made.length > 0)
    ) {
      group.todos.push(todo)
      if (made.length > 0) group.steps = made
    } else groups.push({ start, todos: [todo], steps: made })
  })
  return { todos, before, groups, after, currentId: workedOn(versions, versions.length - 1, last) }
}

const SHORT_LIST = 7
const SHOWN_AROUND = 2

// The to-dos of a long list to show: those around `current`. A line that would hide one to-do is no shorter than it.
export const shownTodos = (count: number, current: number) => {
  if (count <= SHORT_LIST) return { from: 0, to: count }
  const from = current - SHOWN_AROUND
  const to = current + 1 + SHOWN_AROUND
  return { from: from <= 1 ? 0 : from, to: to >= count - 1 ? count : to }
}

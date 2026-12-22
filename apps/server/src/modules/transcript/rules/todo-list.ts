import type { Todo } from "@ivin/contracts/transcript"
import type { TodoChange } from "@ivin/harness"

export const hasTodosLeft = (todos: readonly Todo[]) =>
  todos.some((todo) => todo.status === "pending" || todo.status === "in_progress")

type SentTodo = Extract<TodoChange, { type: "list" }>["todos"][number]

// A to-do keeps its id while its text stays, or when only its text changed in the list.
const wholeList = (
  before: readonly Todo[],
  sent: readonly SentTodo[],
  callId: string,
): readonly Todo[] => {
  const free = new Set(before)
  const take = (old: Todo | undefined) => {
    if (old) free.delete(old)
    return old
  }
  const sameLength = sent.length === before.length
  const inPlace = sent.map(({ text }, index) =>
    sameLength && before[index]?.text === text ? take(before[index]) : undefined,
  )
  const same = sent.map(
    ({ text }, index) => inPlace[index] ?? take([...free].find((old) => old.text === text)),
  )
  return sent.map((todo, index) => {
    const old = before[index]
    const known = same[index] ?? (sameLength && old && free.has(old) ? old : undefined)
    return { ...todo, id: known?.id ?? `${callId}:${index}` }
  })
}

// `callId` makes the ids of the to-dos a harness sends without one.
export const applyTodoChange = (
  before: readonly Todo[],
  change: TodoChange,
  callId: string,
): readonly Todo[] => {
  switch (change.type) {
    case "list":
      return wholeList(before, change.todos, callId)
    case "add": {
      const added: Todo = { id: change.id, text: change.text, status: "pending" }
      // An id given twice means the agent started its numbers again, so the old list is gone.
      return before.some((todo) => todo.id === change.id) ? [added] : [...before, added]
    }
    case "update":
      return before.map((todo) =>
        todo.id === change.id
          ? { ...todo, text: change.text ?? todo.text, status: change.status ?? todo.status }
          : todo,
      )
    case "remove":
      return before.filter((todo) => todo.id !== change.id)
  }
}

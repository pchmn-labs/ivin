import type { Todo } from "@ivin/contracts/transcript"
import type { TodoChange } from "@ivin/harness"

type SentTodo = Extract<TodoChange, { type: "list" }>["todos"][number]

const isDone = ({ status }: SentTodo) => status === "completed" || status === "cancelled"

export const hasTodosLeft = (todos: readonly Todo[]) => todos.some((todo) => !isDone(todo))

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
  // With no text in common, or a done to-do that is not done any more, it is another list.
  const sameList = sameLength && same.some((old) => old !== undefined)
  return sent.map((todo, index) => {
    const old = before[index]
    const reworded = old && free.has(old) && (!isDone(old) || isDone(todo))
    const known = same[index] ?? (sameList && reworded ? old : undefined)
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

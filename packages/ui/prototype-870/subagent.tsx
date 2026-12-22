// PROTOTYPE for #870, throwaway. The docked line at the top of the subagent's view, whatever the variant.
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Sheet } from "./docked.tsx"
import { useFold } from "./parts.tsx"
import { SUBAGENT_TODOS, shownCase, useTodos } from "./todos.ts"

const findPlace = () => {
  const run = [...document.querySelectorAll<HTMLElement>('[data-testid="task-run"]')].find(
    (each) => each.closest('[data-testid="background-task"]') === null,
  )
  if (run === undefined) return null
  const known = run.parentElement!.querySelector<HTMLElement>(":scope > .todo-place")
  if (known !== null) return known
  const place = document.createElement("div")
  place.className = "todo-place"
  run.before(place)
  return place
}

function SubagentList({ place }: { place: HTMLElement }) {
  return createPortal(<Sheet className="todo-subagent" todos={SUBAGENT_TODOS} fold={useFold(false)} />, place)
}

export function SubagentSlot() {
  const { run } = useTodos()
  const [place, setPlace] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (shownCase !== "subagent") return
    const find = () => setPlace(findPlace())
    const observer = new MutationObserver(find)
    observer.observe(document.body, { childList: true, subtree: true })
    find()
    return () => observer.disconnect()
  }, [])
  return place === null ? null : <SubagentList key={run} place={place} />
}

// PROTOTYPE for #870, throwaway. Outline: the to-dos are the turn's headings, and each holds the steps made for it.
import { useLayoutEffect, useEffect, useState } from "react"
import { createPortal, flushSync } from "react-dom"
import { useGlide } from "./glide.ts"
import { Chevron, Glyph, useToggleCommand } from "./parts.tsx"
import { childOf, lastTurn, stepOf, usePlaces } from "./places.ts"
import { type Todo, countOf, hasWork, isDone, listAt, shownCase, useTodos } from "./todos.ts"
import { entriesOf } from "./steps.ts"
import { EarlierStepsLine } from "../src/modules/transcript/ui/turn-work.tsx"

// A long list keeps the ones around the current to-do and counts the others.
const DONE_SHOWN = 2
const NEXT_SHOWN = 2
const SHORT_LIST = 7
// The work done before the list folds like a to-do.
const BEFORE = -1

const stepsBox = () => {
  const turn = lastTurn()
  return turn === undefined ? null : childOf(turn, "iv-turn__steps")
}

const beforeCount = entriesOf(shownCase).filter((entry) => entry.todo < 0).length
// As in the app, a turn at work shows its last steps and counts the others.
const STEPS_SHOWN = 3
const drawAll = () => stepsBox()?.querySelector<HTMLElement>(':scope > .iv-turn__earlier [aria-expanded="false"]')?.click()

function EarlierSteps({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  const steps = Array.from({ length: count }, () => ({ failed: 0 })) as unknown as Parameters<typeof EarlierStepsLine>[0]["steps"]
  return <EarlierStepsLine steps={steps} open={open} onToggle={onToggle} />
}

// To-dos checked off in one update share the steps made since the update before it: nothing says which step was for which.
const groupAt = (todos: readonly Todo[], index: number) => {
  let end = index + 1
  while (end < todos.length && isDone(todos[end]!) && !hasWork(end)) end++
  return todos.slice(index, end)
}
const isGrouped = (todo: Todo, index: number) => index > 0 && isDone(todo) && !hasWork(index)

function Heading({ todos, index, open, onToggle }: { todos: readonly Todo[]; index: number; open: boolean; onToggle: (() => void) | undefined }) {
  const content = todos.map((todo, i) => (
    <span key={todo.text} className="todo-heading__row" data-status={todo.status}>
      <Glyph status={todo.status} />
      <span className="todo-heading__text">{todo.text}</span>
      {onToggle && i === todos.length - 1 && <Chevron open={open} />}
    </span>
  ))
  return onToggle ? (
    <button type="button" className="todo-heading" aria-expanded={open} data-testid={`todo-heading-${index}`} onClick={onToggle}>
      {content}
    </button>
  ) : (
    <div className="todo-heading">{content}</div>
  )
}

function More({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button type="button" className="todo-heading todo-heading--more" onClick={onClick}>
      {text}
    </button>
  )
}

export function Outline() {
  const { done, ended } = useTodos()
  const todos = listAt(done)
  const [toggled, setToggled] = useState<ReadonlyMap<number, boolean>>(new Map())
  const [all, setAll] = useState({ done: false, next: false })
  const [compact, setCompact] = useState(false)
  useToggleCommand(() => setCompact(!compact), true)
  // The to-do in progress: how many of its steps are earlier ones, and whether they show.
  const [earlier, setEarlier] = useState(0)
  const [openEarlierOf, setOpenEarlierOf] = useState<number>()
  const earlierOpen = openEarlierOf === done
  const isOpen = (index: number) => toggled.get(index) ?? (index === done && !ended)
  const listed = todos.length > 0
  const short = todos.length <= SHORT_LIST

  const firstDone = short || all.done || done <= DONE_SHOWN + 1 ? 0 : done - DONE_SHOWN
  const lastNext = short || all.next || todos.length - done - 1 <= NEXT_SHOWN + 1 ? todos.length : done + 1 + NEXT_SHOWN
  const shown = (index: number) =>
    index >= firstDone && index < lastNext && (!compact || (index === done && !ended))

  const places = usePlaces(() => {
    const steps = stepsBox()
    if (steps === null || !listed) return []
    // A done to-do whose steps are not drawn sits before the first step that is.
    const from = (index: number) => {
      for (let i = index; i <= todos.length; i++) {
        const step = stepOf(i)
        if (step !== null) return step
      }
      return null
    }
    const list = []
    if (beforeCount > 0 && !compact) list.push({ key: "before", parent: steps, before: steps.querySelector(':scope > :has([data-item-id^="pre-"])') ?? from(0) })
    if (firstDone > 0 && !compact) list.push({ key: "earlier", parent: steps, before: from(0) })
    for (let i = 0; i < todos.length; i++) {
      if (shown(i) && !isGrouped(todos[i]!, i)) list.push({ key: `${i}`, parent: steps, before: from(i) })
    }
    // Just under the heading in progress, or after the last one once all are done.
    if (earlier > 0 && !ended && (done === todos.length || isOpen(done))) {
      const after = list.findIndex((place) => place.key === `${done}`)
      list.splice(after < 0 ? list.length : after + 1, 0, { key: "hidden", parent: steps, before: from(done) })
    }
    if (lastNext < todos.length && !compact) list.push({ key: "later", parent: steps, before: null })
    const turn = lastTurn()!
    const label = turn.querySelector(":scope > .iv-turn__line .iv-turn__label")
    if (label && !ended) list.push({ key: "count", parent: label, before: null })
    return list
  })

  useGlide(stepsBox)

  // Every step stays in the page, and the headings do the folding.
  useLayoutEffect(() => {
    const apply = () => {
      const steps = stepsBox()
      if (steps === null) return
      steps.toggleAttribute("data-todo-outline", listed)
      if (!listed) return
      let owner = todos.length
      const current: Element[] = []
      for (const child of steps.children) {
        const sentence = child.querySelector(".iv-turn__sentence[data-item-id]")?.getAttribute("data-item-id")
        if (sentence?.startsWith("pre-")) owner = BEFORE
        const index = sentence?.match(/^todo-(\d+)(\+\d+)?$/)?.[1]
        if (index !== undefined) owner = Number(index)
        if (!child.classList.contains("iv-turn__step")) continue
        child.toggleAttribute("data-todo-folded", owner < todos.length && !isOpen(owner))
        if (owner === done && !ended) current.push(child)
      }
      const first = current[0]?.querySelector(".iv-turn__sentence[data-item-id]")?.getAttribute("data-item-id")
      const past = current.slice(0, -STEPS_SHOWN)
      setEarlier(Number(first?.split("+")[1] ?? 0) + past.length)
      if (!earlierOpen) for (const step of past) step.toggleAttribute("data-todo-folded", true)
    }
    apply()
    const observer = new MutationObserver(() => flushSync(apply))
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  })
  useEffect(
    () => () => {
      const steps = stepsBox()
      steps?.removeAttribute("data-todo-outline")
      for (const step of steps?.querySelectorAll("[data-todo-folded]") ?? []) {
        step.removeAttribute("data-todo-folded")
      }
      steps?.querySelector<HTMLElement>(':scope > .iv-turn__earlier [aria-expanded="true"]')?.click()
    },
    [],
  )

  const toggle = (index: number) => {
    setToggled(new Map(toggled).set(index, !isOpen(index)))
    drawAll()
  }

  return [...places].map(([key, place]) => {
    if (key === "count") return createPortal(<span className="todo-turn-count"> · {countOf(todos)} to-dos</span>, place, key)
    if (key === "before")
      return createPortal(<EarlierSteps count={beforeCount} open={isOpen(BEFORE)} onToggle={() => toggle(BEFORE)} />, place, key)
    if (key === "hidden") {
      const onToggle = () => {
        setOpenEarlierOf(earlierOpen ? undefined : done)
        drawAll()
      }
      return createPortal(<EarlierSteps count={earlier} open={earlierOpen} onToggle={onToggle} />, place, key)
    }
    if (key === "earlier") return createPortal(<More text={`${firstDone} earlier to-dos`} onClick={() => setAll({ ...all, done: true })} />, place, key)
    if (key === "later") return createPortal(<More text={`${todos.length - lastNext} more to-dos`} onClick={() => setAll({ ...all, next: true })} />, place, key)
    const index = Number(key)
    const todo = todos[index]
    if (todo === undefined) return null
    const started = (isDone(todo) && hasWork(index)) || (index === done && !ended)
    return createPortal(
      <div className="todo-enter" data-testid={index === done ? "todo-list" : undefined}>
        <Heading todos={groupAt(todos, index)} index={index} open={isOpen(index)} onToggle={started ? () => toggle(index) : undefined} />
      </div>,
      place,
      key,
    )
  })
}

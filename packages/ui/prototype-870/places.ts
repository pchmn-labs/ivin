// PROTOTYPE for #870, throwaway. Holds places for a variant inside the app's own turn, whose code does not change.
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

export interface Place {
  readonly key: string
  readonly parent: Element
  // The place goes just before this node, or last.
  readonly before: Element | null
}

export const lastTurn = () =>
  [...document.querySelectorAll<HTMLElement>('.iv-transcript__rows [data-testid="turn"]')].at(-1)
// A step on its way out sits in a wrapper, so this is the direct child of the turn's steps that holds it.
// The app draws only the last steps of a live turn, so it may not be the to-do's first one.
export const stepOf = (index: number) => {
  const sentence = document.querySelector(`.iv-turn__sentence:is([data-item-id="todo-${index}"], [data-item-id^="todo-${index}+"])`)
  return sentence?.closest(".iv-turn__steps > *") ?? null
}
export const childOf = (parent: Element, className: string) =>
  [...parent.children].find((child) => child.classList.contains(className)) ?? null

export const usePlaces = (find: () => readonly Place[]) => {
  const kept = useRef(new Map<string, HTMLElement>())
  const latest = useRef(find)
  const [places, setPlaces] = useState<ReadonlyMap<string, HTMLElement>>(new Map())
  const put = useRef(() => {
    const wanted = latest.current()
    let changed = false
    let after: { parent: Element; before: Element | null; node: Element } | undefined
    // From the last to the first, so two places before the same node keep their order.
    for (const { key, parent, before } of wanted.toReversed()) {
      let node = kept.current.get(key)
      if (node === undefined) {
        node = document.createElement("div")
        node.className = "todo-place"
        kept.current.set(key, node)
        changed = true
      }
      const next = after !== undefined && after.parent === parent && after.before === before ? after.node : before
      if (node.parentElement !== parent || node.nextElementSibling !== next) parent.insertBefore(node, next)
      after = { parent, before, node }
    }
    const keys = new Set(wanted.map((place) => place.key))
    for (const [key, node] of kept.current)
      if (!keys.has(key)) {
        kept.current.delete(key)
        changed = true
        // After React has emptied it.
        setTimeout(() => node.remove())
      }
    if (changed) setPlaces(new Map(kept.current))
  })
  // Before the paint, so nothing shows at its old place for one frame.
  useLayoutEffect(() => {
    latest.current = find
    put.current()
  })
  useEffect(() => {
    const nodes = kept.current
    const observer = new MutationObserver(() => flushSync(() => put.current()))
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      setTimeout(() => nodes.forEach((node) => node.remove()))
    }
  }, [])
  return places
}

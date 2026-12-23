import { useEffect, useLayoutEffect, useRef, type PointerEvent } from "react"
import type { DragReorderOptions, ReorderItem } from "@ivin/plugin-api/ui"
import { clampOffset, shifts, targetIndex, type Span } from "./slots.ts"
import "./drag-reorder.css"

const threshold = 4
const settleFallbackMs = 250
// Past it the list never took the new order, so its items slide back.
const reorderWaitMs = 1000

let active = false
const listeners = new Set<(active: boolean) => void>()
const setActive = (next: boolean) => {
  active = next
  for (const listener of listeners) listener(next)
}

export const isDragReordering = () => active

export const onDragReorderChange = (listener: (active: boolean) => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

// The list as a drag shows it: `offsets` are how far each item sits from its place in `order`.
export interface Arrangement {
  readonly order: ReadonlyArray<string>
  readonly elements: ReadonlyArray<HTMLElement>
  readonly spans: ReadonlyArray<Span>
  readonly offsets: ReadonlyArray<number>
  readonly moved: string
  readonly to: number
}

interface Drag {
  readonly key: string
  readonly pointerId: number
  readonly origin: number
  readonly owner: HTMLElement
  readonly order: string
  started: boolean
  keys: ReadonlyArray<string>
  elements: HTMLElement[]
  spans: Span[]
  from: number
  to: number
}

// The press ended a drag, not a click on the item.
const swallowClick = () => {
  const stop = (click: MouseEvent) => {
    click.stopPropagation()
    click.preventDefault()
  }
  window.addEventListener("click", stop, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }))
}

const endReordering = () => {
  delete document.documentElement.dataset.reordering
  setActive(false)
}

export function useDragReorder({
  axis,
  keys,
  onMove,
  onArrange,
}: DragReorderOptions & {
  // Runs as the dragged item moves, then with null once the items lose their offsets.
  readonly onArrange?: (arrangement: Arrangement | null) => void
}) {
  const elements = useRef(new Map<string, HTMLElement>())
  const refs = useRef(new Map<string, (element: HTMLElement | null) => () => void>())
  const drag = useRef<Drag | null>(null)
  const settling = useRef<{ elements: HTMLElement[]; timer: number; moved: boolean } | null>(null)
  const latest = useRef({ axis, keys, onMove, onArrange })
  const detach = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    latest.current = { axis, keys, onMove, onArrange }
  })

  const property = () => (latest.current.axis === "x" ? "--iv-reorder-x" : "--iv-reorder-y")
  const coordinate = (event: { clientX: number; clientY: number }) =>
    latest.current.axis === "x" ? event.clientX : event.clientY

  const place = (element: HTMLElement, offset: number, state: "drag" | "shift" | "settle") => {
    element.dataset.reorder = state
    element.style.setProperty(property(), `${offset}px`)
  }

  const clear = (list: ReadonlyArray<HTMLElement>) => {
    for (const element of list) {
      delete element.dataset.reorder
      element.style.removeProperty("--iv-reorder-x")
      element.style.removeProperty("--iv-reorder-y")
    }
    latest.current.onArrange?.(null)
  }

  const arrange = (current: Drag, to: number, offsets: ReadonlyArray<number>) => {
    const { keys: order, elements: list, spans, key: moved } = current
    latest.current.onArrange?.({ order, elements: list, spans, offsets, moved, to })
  }

  const endSettling = () => {
    const current = settling.current
    if (current === null) return
    window.clearTimeout(current.timer)
    clear(current.elements)
    settling.current = null
  }

  const finish = (current: Drag, to: number) => {
    detach.current()
    drag.current = null
    if (current.owner.hasPointerCapture(current.pointerId))
      current.owner.releasePointerCapture(current.pointerId)
    endReordering()
    const offsets = shifts(current.spans, current.from, to)
    current.elements.forEach((element, index) =>
      place(element, offsets[index]!, index === current.from ? "settle" : "shift"),
    )
    arrange(current, to, offsets)
    const dragged = current.elements[current.from]!
    const moved = to !== current.from
    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      dragged.removeEventListener("transitionend", onSlid)
      window.clearTimeout(settling.current?.timer)
      // `to` counts in the order the drag started with.
      if (!moved || latest.current.keys.join("\n") !== current.order) return endSettling()
      settling.current = {
        elements: current.elements,
        moved: true,
        timer: window.setTimeout(endSettling, reorderWaitMs),
      }
      const { keys: order, onMove: move } = latest.current
      move(current.key, order[to]!, to > current.from ? "after" : "before")
    }
    settling.current = {
      elements: current.elements,
      moved: false,
      timer: window.setTimeout(settle, settleFallbackMs),
    }
    // A child's own transition bubbles here too.
    const onSlid = (event: TransitionEvent) => {
      if (event.target === dragged && event.propertyName === "translate") settle()
    }
    dragged.addEventListener("transitionend", onSlid)
  }

  const start = (current: Drag) => {
    const { keys: order } = latest.current
    const list = order.map((key) => elements.current.get(key))
    if (list.some((element) => element === undefined)) return false
    current.elements = list as HTMLElement[]
    current.keys = order
    current.from = order.indexOf(current.key)
    current.to = current.from
    current.spans = current.elements.map((element) => {
      const box = element.getBoundingClientRect()
      return latest.current.axis === "x"
        ? { start: box.left, size: box.width }
        : { start: box.top, size: box.height }
    })
    current.started = true
    // Keeps the other items' hover off while the pointer crosses them.
    current.owner.setPointerCapture(current.pointerId)
    window.getSelection()?.removeAllRanges()
    document.documentElement.dataset.reordering = ""
    setActive(true)
    return true
  }

  const follow = (current: Drag, delta: number) => {
    const offset = clampOffset(current.spans, current.from, delta)
    current.to = targetIndex(current.spans, current.from, offset)
    const offsets = shifts(current.spans, current.from, current.to)
    current.elements.forEach((element, index) =>
      index === current.from
        ? place(element, offset, "drag")
        : place(element, offsets[index]!, "shift"),
    )
    arrange(current, current.to, offsets)
  }

  const onPointerDown = (key: string, event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || drag.current !== null || settling.current !== null) return
    const control = (event.target as Element).closest("input, textarea, [aria-haspopup]")
    if (control !== null && event.currentTarget.contains(control)) return
    const current: Drag = {
      key,
      pointerId: event.pointerId,
      origin: coordinate(event),
      owner: event.currentTarget,
      order: latest.current.keys.join("\n"),
      started: false,
      keys: [],
      elements: [],
      spans: [],
      from: 0,
      to: 0,
    }
    drag.current = current

    const move = (moveEvent: globalThis.PointerEvent) => {
      if (moveEvent.pointerId !== current.pointerId) return
      const delta = coordinate(moveEvent) - current.origin
      if (!current.started && (Math.abs(delta) < threshold || !start(current))) return
      follow(current, delta)
    }
    const forget = () => {
      detach.current()
      drag.current = null
    }
    const up = (upEvent: globalThis.PointerEvent) => {
      if (upEvent.pointerId !== current.pointerId) return
      if (!current.started) return forget()
      swallowClick()
      finish(current, current.to)
    }
    const cancel = (cancelEvent: globalThis.PointerEvent) => {
      if (cancelEvent.pointerId !== current.pointerId) return
      if (current.started) finish(current, current.from)
      else forget()
    }
    const escape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== "Escape" || !current.started) return
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      finish(current, current.from)
      // The button is still down: its release must not click the item either.
      window.addEventListener("pointerup", swallowClick, { once: true })
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", escape, { capture: true })
    detach.current = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", escape, { capture: true })
      detach.current = () => {}
    }
  }

  const order = keys.join("\n")
  // Runs before the paint that shows the new order, so the items lose their offsets as they land there.
  useLayoutEffect(() => {
    if (settling.current?.moved) endSettling()
    const current = drag.current
    if (current?.started) finish(current, current.from)
  }, [order])

  useEffect(
    () => () => {
      const current = drag.current
      detach.current()
      if (current?.started) {
        endReordering()
        clear(current.elements)
      }
      if (settling.current !== null) {
        window.clearTimeout(settling.current.timer)
        clear(settling.current.elements)
      }
    },
    [],
  )

  const refFor = (key: string) => {
    let ref = refs.current.get(key)
    if (ref === undefined) {
      ref = (element) => {
        if (element !== null) elements.current.set(key, element)
        return () => {
          if (elements.current.get(key) === element) elements.current.delete(key)
        }
      }
      refs.current.set(key, ref)
    }
    return ref
  }

  return {
    item: (key: string): ReorderItem => ({
      ref: refFor(key),
      onPointerDown: (event) => onPointerDown(key, event),
      "data-reorder-item": "",
    }),
  }
}

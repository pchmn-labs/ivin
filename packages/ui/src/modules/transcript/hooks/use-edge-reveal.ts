import { useEffect, useState, type RefObject } from "react"

// A narrow gutter still opens from this far off the edge.
const MIN_REACH = 64
const CLOSE_DELAY = 220

export function useEdgeReveal(
  side: RefObject<HTMLElement | null>,
  edge: "left" | "right" = "right",
): boolean {
  const [revealed, setRevealed] = useState(false)
  useEffect(() => {
    const element = side.current
    const host = element?.parentElement
    // The host lets the pointer through when it is a blank session's overlay, so its parent listens.
    const area = host?.parentElement
    if (!element || !host || !area) return
    let box = host.getBoundingClientRect()
    let reach = Math.max(MIN_REACH, element.offsetWidth)
    let shown = false
    let closing: ReturnType<typeof setTimeout> | undefined
    const measure = () => {
      box = host.getBoundingClientRect()
      reach = Math.max(MIN_REACH, element.offsetWidth)
    }
    const show = (near: boolean) => {
      if (near) {
        clearTimeout(closing)
        closing = undefined
        if (shown) return
        shown = true
        setRevealed(true)
      } else if (shown && closing === undefined) {
        closing = setTimeout(() => {
          closing = undefined
          shown = false
          setRevealed(false)
        }, CLOSE_DELAY)
      }
    }
    const onMove = (event: PointerEvent) =>
      show(
        (edge === "left"
          ? event.clientX >= box.left && event.clientX <= box.left + reach
          : event.clientX >= box.right - reach && event.clientX <= box.right) &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom,
      )
    const onLeave = () => show(false)
    const resizes = new ResizeObserver(measure)
    resizes.observe(host)
    area.addEventListener("pointerenter", measure)
    area.addEventListener("pointermove", onMove)
    area.addEventListener("pointerleave", onLeave)
    return () => {
      clearTimeout(closing)
      resizes.disconnect()
      area.removeEventListener("pointerenter", measure)
      area.removeEventListener("pointermove", onMove)
      area.removeEventListener("pointerleave", onLeave)
    }
  }, [side, edge])
  return revealed
}

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"

const TIMING = { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }

// What a change moves in the box slides to its new place from where it is on screen, and a new step fades in.
// A change of `scope` is shown at once.
export function useGlide(box: RefObject<HTMLElement | null>, scope: unknown) {
  const settle = useRef((_still: boolean) => {})
  const shownScope = useRef(scope)

  useEffect(() => {
    const element = box.current
    if (element === null) return
    const observer = new ResizeObserver(() => settle.current(false))
    observer.observe(element)
    return () => observer.disconnect()
  }, [box])

  useLayoutEffect(() => {
    let tops = new Map<Element, number>()
    const running = new Map<Element, Animation>()
    settle.current = (still) => {
      const element = box.current
      if (element === null) return
      // Measuring a turn the browser skips would make it lay the turn out.
      if (!element.checkVisibility({ contentVisibilityAuto: true })) {
        tops = new Map()
        return
      }
      const skips =
        still || tops.size === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches
      const next = new Map<Element, number>()
      const moves: Array<() => void> = []
      for (const child of element.children) {
        if (!(child instanceof HTMLElement)) continue
        const top = child.offsetTop
        next.set(child, top)
        if (skips) continue
        const before = tops.get(child)
        if (before === undefined) {
          if (child.classList.contains("iv-turn__step"))
            moves.push(() => void child.animate([{ opacity: 0 }, { opacity: 1 }], TIMING))
          continue
        }
        if (before === top) continue
        const slid = running.has(child)
          ? new DOMMatrixReadOnly(getComputedStyle(child).transform).m42
          : 0
        moves.push(() => {
          running.get(child)?.cancel()
          const slide = child.animate(
            [{ transform: `translateY(${before + slid - top}px)` }, { transform: "none" }],
            TIMING,
          )
          running.set(child, slide)
          slide.onfinish = () => {
            if (running.get(child) === slide) running.delete(child)
          }
        })
      }
      tops = next
      for (const child of running.keys()) if (!next.has(child)) running.delete(child)
      for (const move of moves) move()
    }
    return () => {
      for (const slide of running.values()) slide.cancel()
    }
  }, [box])

  // On every render: what moved can leave the box's height as it was.
  useLayoutEffect(() => {
    settle.current(shownScope.current !== scope)
    shownScope.current = scope
  })
}

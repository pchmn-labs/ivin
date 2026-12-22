// PROTOTYPE for #870, throwaway. What a change moves in the turn slides to its new place, from where it is on screen.
import { useEffect } from "react"

const TIMING = { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }

export const useGlide = (findBox: () => Element | null) => {
  useEffect(() => {
    let box: Element | null = null
    let tops = new Map<Element, number>()
    const running = new Map<Element, Animation>()
    let frame = 0
    const settle = () => {
      if (box === null) return
      const origin = box.getBoundingClientRect().top
      const still = document.querySelector("[data-instant]") !== null || matchMedia("(prefers-reduced-motion: reduce)").matches
      const next = new Map<Element, number>()
      const moves: (() => void)[] = []
      for (const child of box.children) {
        const rect = child.getBoundingClientRect()
        if (rect.height === 0) continue
        const offset = running.has(child) ? new DOMMatrix(getComputedStyle(child).transform).m42 : 0
        const top = rect.top - origin - offset
        next.set(child, top)
        const before = tops.get(child)
        if (still || tops.size === 0) continue
        if (before === undefined) {
          if (child.classList.contains("iv-turn__step")) moves.push(() => child.animate([{ opacity: 0 }, { opacity: 1 }], TIMING))
          continue
        }
        if (Math.abs(before - top) < 0.5) continue
        moves.push(() => {
          running.get(child)?.cancel()
          const slide = child.animate([{ transform: `translateY(${before + offset - top}px)` }, { transform: "none" }], TIMING)
          running.set(child, slide)
          slide.onfinish = () => running.get(child) === slide && running.delete(child)
        })
      }
      tops = next
      for (const move of moves) move()
    }
    const resize = new ResizeObserver(settle)
    const watch = () => {
      const found = findBox()
      if (found !== box) {
        resize.disconnect()
        box = found
        tops = new Map()
        if (box !== null) resize.observe(box)
      }
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(settle)
    }
    const mutation = new MutationObserver(watch)
    mutation.observe(document.body, { childList: true, subtree: true, attributeFilter: ["data-todo-folded", "aria-expanded"] })
    watch()
    return () => {
      mutation.disconnect()
      resize.disconnect()
      cancelAnimationFrame(frame)
      for (const slide of running.values()) slide.cancel()
    }
  }, [])
}

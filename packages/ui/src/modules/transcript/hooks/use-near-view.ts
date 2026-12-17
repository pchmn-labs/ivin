import { type RefObject, useEffect, useState } from "react"

// Within a view's length of the view, so an image is back before it scrolls in.
const NEAR = "100%"

const scrollingAncestor = (element: Element) => {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(at)
    if (/auto|scroll/.test(overflowX + overflowY)) return at
  }
  return null
}

// Whether the element is near its scrolling ancestor's view; always true when not enabled.
export function useNearView(element: RefObject<Element | null>, enabled: boolean) {
  const [near, setNear] = useState(!enabled)
  useEffect(() => {
    const target = element.current
    if (!enabled || !target) return
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries.at(-1)
        if (last) setNear(last.isIntersecting)
      },
      { root: scrollingAncestor(target), rootMargin: NEAR },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [element, enabled])
  return near
}

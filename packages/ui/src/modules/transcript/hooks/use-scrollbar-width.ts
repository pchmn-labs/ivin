import { useCallback, useRef } from "react"

// Lets the composer below the list follow the list's centre when a scrollbar narrows it.
export function useScrollbarWidth() {
  const resizes = useRef<ResizeObserver | null>(null)
  return useCallback((element: HTMLElement | Window | null) => {
    resizes.current?.disconnect()
    if (!(element instanceof HTMLElement)) return
    const session = element.closest<HTMLElement>(".iv-session-view")
    if (!session) return
    const measure = () =>
      session.style.setProperty(
        "--iv-scrollbar-width",
        `${element.offsetWidth - element.clientWidth}px`,
      )
    // The content box shrinks when a scrollbar appears, so this also fires then.
    resizes.current = new ResizeObserver(measure)
    resizes.current.observe(element)
    measure()
  }, [])
}

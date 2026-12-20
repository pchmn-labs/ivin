import { useCallback, useRef } from "react"

// A row drawn only once in view grows from its top, which anchoring cannot hold: a fast scroll then loads page after page.
const AHEAD = "200%"

export function useDrawAhead() {
  const cleanup = useRef<() => void>(undefined)
  return useCallback((view: HTMLElement | null) => {
    cleanup.current?.()
    cleanup.current = undefined
    const rows = view?.querySelector(".iv-transcript__rows")
    if (!view || !rows) return
    const near = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) entry.target.toggleAttribute("data-near", entry.isIntersecting)
      },
      { root: view, rootMargin: `${AHEAD} 0px ${AHEAD} 0px` },
    )
    for (const row of rows.children) near.observe(row)
    const added = new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) if (node instanceof Element) near.observe(node)
        for (const node of change.removedNodes) if (node instanceof Element) near.unobserve(node)
      }
    })
    added.observe(rows, { childList: true })
    cleanup.current = () => {
      near.disconnect()
      added.disconnect()
    }
  }, [])
}

import { useCallback, useEffect, useRef } from "react"

// The first row brought to the top of the view counts as in view, whatever the rounding.
const SLACK = 2

const topInView = (top: HTMLElement, view: HTMLElement) =>
  top.getBoundingClientRect().bottom >= view.getBoundingClientRect().top - SLACK

// Loads older items when the top of the list comes into view, page after page while it stays there.
export function useLoadBefore({
  oldestId,
  hasBefore,
  load,
}: {
  // The oldest item loaded, whether a row shows it or not.
  oldestId: string | undefined
  hasBefore: boolean
  load: () => void
}) {
  const loading = useRef(false)
  const watched = useRef<{ top: HTMLElement; view: HTMLElement } | null>(null)
  const latest = useRef({ hasBefore, load })
  latest.current = { hasBefore, load }

  const loadIfTopShows = useCallback(() => {
    const at = watched.current
    if (!at || !latest.current.hasBefore || !topInView(at.top, at.view)) return false
    loading.current = true
    latest.current.load()
    return true
  }, [])

  useEffect(() => {
    if (loading.current && !loadIfTopShows()) loading.current = false
  }, [oldestId, loadIfTopShows])

  const observer = useRef<IntersectionObserver | null>(null)
  return useCallback(
    (top: HTMLElement | null) => {
      observer.current?.disconnect()
      // The marker above the first row sits in the list's content.
      const view = top?.parentElement?.parentElement
      watched.current = top && view ? { top, view } : null
      if (!top || !view) return
      observer.current = new IntersectionObserver(
        (entries) => {
          if (entries.at(-1)?.isIntersecting && !loading.current) loadIfTopShows()
        },
        { root: view, rootMargin: `${SLACK}px 0px 0px 0px` },
      )
      observer.current.observe(top)
    },
    [loadIfTopShows],
  )
}

import { useCallback, useLayoutEffect, useRef } from "react"
import { lastTurnMessageId, type TranscriptRow } from "../rules/turns.ts"
import { offsetInView, rowWithId, scrollRowTo, scrollToEnd } from "../ui/transcript-rows.ts"

const END_SLACK = 2
// A scroll this long after a key, a touch or a wheel turn is the user's, not a row that changed size.
const USER_SCROLL_MS = 300
// The glide stays under two lines behind the end, so the line being written stays in view.
const MAX_LAG = 40
const MIN_GROWTH_GAP_MS = 50
const FIRST_GROWTH_GAP_MS = 150
// A longer wait between two growths is a pause, not the pace of the stream.
const MAX_GROWTH_GAP_MS = 500

const UP_KEYS = new Set(["ArrowUp", "PageUp", "Home"])

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

export function useFollowTranscript({
  rows,
  live,
  following,
}: {
  rows: ReadonlyArray<TranscriptRow>
  live: boolean
  following: React.RefObject<boolean>
}) {
  const scroller = useRef<HTMLElement | null>(null)
  const userAt = useRef(Number.NEGATIVE_INFINITY)
  const scrollbarHeld = useRef(false)
  const lastTop = useRef(0)
  const lastHeight = useRef(0)
  const frame = useRef(0)
  const glide = useRef({
    end: 0,
    grewAt: Number.NEGATIVE_INFINITY,
    gap: FIRST_GROWTH_GAP_MS,
    speed: 0,
  })

  const stopGlide = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }

  const stopFollowing = () => {
    following.current = false
    stopGlide()
  }

  const glideToEnd = (view: HTMLElement) => {
    const end = () => view.scrollHeight - view.clientHeight
    if (reducedMotion() || end() - view.scrollTop > view.clientHeight) {
      stopGlide()
      view.scrollTop = end()
      glide.current.end = end()
      return
    }
    if (frame.current) return
    let last = performance.now()
    const step = (now: number) => {
      const state = glide.current
      const target = end()
      if (target > state.end + 0.5) {
        const gap = now - state.grewAt
        if (gap <= MAX_GROWTH_GAP_MS) state.gap = Math.max(MIN_GROWTH_GAP_MS, (state.gap + gap) / 2)
        state.grewAt = now
        // Covers the way left by the time the next growth is due, so a steady stream moves steadily.
        state.speed = (target - view.scrollTop) / state.gap
      }
      state.end = target
      const remaining = target - view.scrollTop
      if (!following.current || remaining < 1) {
        frame.current = 0
        if (following.current) view.scrollTop = target
        return
      }
      // A move under a pixel can round to none and never arrive.
      const moved = Math.max(1, state.speed * (now - last))
      last = now
      view.scrollTop = Math.max(view.scrollTop + moved, target - MAX_LAG)
      frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }

  // A row the user brought into view, held where it is until they scroll, as rows around it are drawn.
  // Found again each time: a turn's row takes a new id when its first items load.
  const pinned = useRef<{ find: () => HTMLElement | null; offset: number } | null>(null)
  const pin = useCallback((find: () => HTMLElement | null) => {
    const view = scroller.current
    const row = find()
    if (view && row) pinned.current = { find, offset: offsetInView(view, row) }
  }, [])
  const unpin = () => {
    pinned.current = null
  }

  const settle = () => {
    const view = scroller.current
    if (!view) return
    if (following.current) glideToEnd(view)
    else if (pinned.current) {
      const row = pinned.current.find()
      if (row) scrollRowTo(view, row, pinned.current.offset)
    }
  }

  const onScroll = useCallback(() => {
    const view = scroller.current
    if (!view) return
    const atEnd = view.scrollHeight - view.clientHeight - view.scrollTop < END_SLACK
    // The glide only moves down, so a move up is the user's or a shorter list.
    const up = view.scrollTop < lastTop.current - 1
    const shorter = view.scrollHeight < lastHeight.current
    lastTop.current = view.scrollTop
    lastHeight.current = view.scrollHeight
    // A find in the page or a script scrolls without a key, a wheel or the scrollbar.
    const byUser =
      scrollbarHeld.current || performance.now() - userAt.current < USER_SCROLL_MS || !shorter
    if (atEnd) {
      following.current = true
    } else if (up && byUser) {
      stopFollowing()
    }
  }, [])

  // The scroll event comes a frame after the wheel; a row growing in between would pull the view back.
  const onWheel = useCallback((event: WheelEvent) => {
    userAt.current = performance.now()
    unpin()
    if (event.deltaY < 0) stopFollowing()
  }, [])
  // A touch drag scrolls either way; reaching the end again follows again.
  const onTouch = useCallback(() => {
    userAt.current = performance.now()
    unpin()
    stopFollowing()
  }, [])
  // Like the wheel, a key or a touch must stop following before a growing row pulls the view back.
  const onKeyDown = useCallback((event: KeyboardEvent) => {
    userAt.current = performance.now()
    unpin()
    if (UP_KEYS.has(event.key) || (event.key === " " && event.shiftKey)) stopFollowing()
  }, [])
  const onPointerDown = useCallback((event: PointerEvent) => {
    unpin()
    if (event.target === scroller.current) scrollbarHeld.current = true
  }, [])
  const onPointerUp = useCallback(() => {
    scrollbarHeld.current = false
  }, [])
  // Folding or unfolding never moves the view, which scroll anchoring would do for content added above its anchor.
  const onClick = useCallback((event: MouseEvent) => {
    const control = (event.target as Element).closest<HTMLElement>("[aria-expanded]")
    const view = scroller.current
    if (!control || !view) return
    stopFollowing()
    const rowId = control.closest<HTMLElement>("[data-list-row]")?.dataset.listRow
    if (rowId !== undefined) pin(() => rowWithId(view, rowId))
  }, [])

  const resizes = useRef<ResizeObserver | null>(null)
  const scrollerRef = useCallback(
    (element: HTMLElement | Window | null) => {
      const previous = scroller.current
      previous?.removeEventListener("scroll", onScroll)
      previous?.removeEventListener("wheel", onWheel)
      previous?.removeEventListener("touchmove", onTouch)
      previous?.removeEventListener("keydown", onKeyDown)
      previous?.removeEventListener("pointerdown", onPointerDown)
      previous?.removeEventListener("click", onClick)
      window.removeEventListener("pointerup", onPointerUp)
      resizes.current?.disconnect()
      stopGlide()
      scroller.current = element instanceof HTMLElement ? element : null
      const view = scroller.current
      if (!view) return
      view.addEventListener("scroll", onScroll)
      view.addEventListener("wheel", onWheel, { passive: true })
      view.addEventListener("touchmove", onTouch, { passive: true })
      view.addEventListener("keydown", onKeyDown)
      view.addEventListener("pointerdown", onPointerDown)
      view.addEventListener("click", onClick)
      window.addEventListener("pointerup", onPointerUp)
      resizes.current = new ResizeObserver(settle)
      const content = view.querySelector(".iv-transcript__content")
      if (content) resizes.current.observe(content)
      // A transcript opens at its end, not gliding there from its top.
      if (following.current) scrollToEnd(view)
    },
    [onScroll, onWheel, onTouch, onKeyDown, onPointerDown, onPointerUp, onClick],
  )

  const turn = lastTurnMessageId(rows)
  const previousTurn = useRef(turn)
  useLayoutEffect(() => {
    const sent = previousTurn.current !== undefined && previousTurn.current !== turn
    previousTurn.current = turn
    if (!sent) return
    // A message sent while scrolled up still shows its answer.
    const wasFollowing = following.current
    following.current = true
    if (wasFollowing) settle()
    else if (scroller.current) scrollToEnd(scroller.current)
  }, [turn])

  useLayoutEffect(() => settle(), [rows, live])

  return { scrollerRef, scroller, pin }
}

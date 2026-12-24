import { DRAWING_MAX_HEIGHT, drawingPage, type DrawingTheme } from "@ivin/contracts/drawing"
import { IconButton } from "@ivin/kit"
import type { DrawingViewProps } from "@ivin/plugin-api/ui"
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useThemeVersion } from "../../../core/theme/use-theme-version.ts"
import { replayFrameEvents } from "../adapters/frame-events.ts"
import { savePage } from "../adapters/save-page.ts"
import { useNearView } from "../hooks/use-near-view.ts"
import "./drawing-view.css"

const windowTheme = (): DrawingTheme => {
  const style = getComputedStyle(document.documentElement)
  return {
    scheme: style.colorScheme === "light" ? "light" : "dark",
    valueOf: (token) => style.getPropertyValue(token),
  }
}

// Runs `measure` with each animation at its end, since one that brings the content in starts at another size.
const withAnimationsEnded = (content: Document, measure: () => void) => {
  const animations = content.getAnimations().map((animation) => {
    const { currentTime } = animation
    const { delay = 0, duration, iterations = 1 } = animation.effect!.getComputedTiming()
    const runs = iterations === Infinity ? 1 : iterations
    // Just before the end, past which an animation can leave its last frame.
    animation.currentTime = delay + Number(duration) * runs - 0.01
    return { animation, currentTime }
  })
  measure()
  for (const { animation, currentTime } of animations) animation.currentTime = currentTime
}

// The frame takes its content's size, and the box around it scrolls what goes past.
const fitFrame = (box: HTMLElement, frame: HTMLIFrameElement) => {
  const content = frame.contentDocument?.documentElement
  if (!content || box.clientWidth === 0) return
  // No height, so one set from the viewport's does not add to the content's.
  frame.style.height = "0"
  frame.style.width = `${box.clientWidth}px`
  const width = content.scrollWidth
  frame.style.width = `${width}px`
  const height = content.scrollHeight
  frame.style.height = `${height}px`
  const sheet = frame.parentElement!
  sheet.style.width = `${width}px`
  sheet.style.height = `${height}px`
}

const pauseWhenHidden = (frame: HTMLIFrameElement) =>
  frame.contentDocument?.documentElement.toggleAttribute(
    "data-paused",
    document.visibilityState === "hidden",
  )

export function DrawingView({ drawing }: DrawingViewProps) {
  const version = useThemeVersion()
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const fit = () => {
    const content = frame.current?.contentDocument
    if (content) withAnimationsEnded(content, () => fitFrame(box.current!, frame.current!))
  }
  const near = useNearView(box, true)
  const page = useMemo(() => {
    void version
    return drawingPage(drawing, windowTheme(), false)
  }, [drawing, version])

  useLayoutEffect(() => {
    box.current!.style.maxHeight = `${DRAWING_MAX_HEIGHT}px`
    const observer = new ResizeObserver(() => fit())
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const update = () => frame.current && pauseWhenHidden(frame.current)
    document.addEventListener("visibilitychange", update)
    return () => document.removeEventListener("visibilitychange", update)
  }, [])

  return (
    <figure className="iv-drawing" data-testid="drawing" aria-label={drawing.title}>
      <div ref={box} className="iv-drawing__box">
        <div className="iv-drawing__sheet">
          {near && (
            <iframe
              ref={frame}
              className="iv-drawing__frame"
              title={drawing.title}
              // Never with allow-scripts: the drawing could then take its own sandbox off.
              sandbox="allow-same-origin"
              srcDoc={page}
              scrolling="no"
              tabIndex={-1}
              onLoad={({ currentTarget }) => {
                fit()
                pauseWhenHidden(currentTarget)
                replayFrameEvents(currentTarget)
                // A block the user unfolds changes the height; the event does not bubble.
                currentTarget.contentDocument!.addEventListener("toggle", fit, true)
              }}
            />
          )}
        </div>
      </div>
      <div className="iv-drawing__actions">
        <IconButton
          icon="download"
          label="Export as an HTML file"
          size="sm"
          onClick={() => savePage(drawing.title, drawingPage(drawing, windowTheme(), true))}
        />
      </div>
    </figure>
  )
}

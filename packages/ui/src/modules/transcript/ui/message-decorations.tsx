import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { HighlightedRange, MessageMark, TextRange } from "@ivin/plugin-api/ui"
import { useContext, useLayoutEffect, useRef, useState } from "react"
import { Button, IconButton, Icon } from "@ivin/kit"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { shownHighlightsAtom, shownMessageMarksAtom } from "../../plugin/atoms/contributions.ts"
import { reportPluginFailureAtom } from "../../plugin/atoms/report-plugin-failure.ts"
import { drawnRange, drawnText, textRects } from "../adapters/drawn-text.ts"
import { lightOf, litOf, type JumpTarget } from "../atoms/jump-target.ts"
import { gapBetween, lineBoxes, locateRange, type Box } from "../rules/highlight-lines.ts"
import "./message-decorations.css"

interface Props {
  readonly sessionId: string
  readonly itemId: string
  readonly role: "user" | "assistant"
  // The message's row, once drawn: offsets and boxes are measured in it.
  readonly item: HTMLElement | null
}

// Each contribution is a hook: a new key when plugins come or go keeps the hook order fixed per mount.
export function MessageDecorations(props: Props) {
  const highlights = useAtomValue(shownHighlightsAtom)
  const marks = useAtomValue(shownMessageMarksAtom)
  return (
    <Decorations
      key={[...highlights, ...marks].map((c) => c.pluginId).join(" ")}
      {...props}
      useRanges={highlights.map(({ pluginId, highlights }) => ({
        pluginId,
        use: highlights.useRanges,
      }))}
      useMarks={marks.map(({ pluginId, marks }) => ({ pluginId, use: marks.useMark }))}
    />
  )
}

interface Owned<T> {
  readonly pluginId: string
  readonly use: T
}

interface OwnedRange {
  readonly pluginId: string
  readonly range: HighlightedRange
}

interface Drawn {
  readonly ranges: ReadonlyArray<OwnedRange & { readonly boxes: Box[] }>
  readonly flash: Box[]
  readonly gutter: { readonly left: number; readonly top: number } | null
}

const NOTHING: Drawn = { ranges: [], flash: [], gutter: null }
// Keep in step with message-decorations.css.
const GUTTER_SIZE = 20
const GUTTER_GAP = 6
const WHOLE_INSET = 8
const ACTION_HEIGHT = 24
const ACTION_GAP = 4

function Decorations({
  sessionId,
  itemId,
  role,
  item,
  useRanges,
  useMarks,
}: Props & {
  readonly useRanges: ReadonlyArray<
    Owned<(sessionId: string, itemId: string) => ReadonlyArray<HighlightedRange>>
  >
  readonly useMarks: ReadonlyArray<Owned<(sessionId: string, itemId: string) => MessageMark | null>>
}) {
  const ranges = useRanges.flatMap(({ pluginId, use }) =>
    use(sessionId, itemId).map((range) => ({ pluginId, range })),
  )
  const mark = useMarks
    .map(({ pluginId, use }) => ({ pluginId, mark: use(sessionId, itemId) }))
    .find((entry) => entry.mark !== null)
  const lit = useAtomValue(litOf(sessionId)(itemId))
  const setLight = useAtomSet(lightOf(sessionId))
  const run = useRunContributed()
  const [drawn, setDrawn] = useState<Drawn>(NOTHING)
  const [hovered, setHovered] = useState<number | null>(null)
  const action = useRef<HTMLElement | null>(null)

  const key = ranges.map(({ range }) => `${range.start}:${range.end}:${range.text}`).join("|")
  const hasMark = mark !== undefined
  useLayoutEffect(() => {
    const element = item
    if (element === null) return
    // Most messages hold nothing to draw: they measure nothing and observe nothing.
    if (ranges.length === 0 && lit === null && !hasMark) {
      setDrawn(NOTHING)
      return
    }
    const draw = () => setDrawn(measure(element, role, ranges, lit, hasMark))
    draw()
    const resizes = new ResizeObserver(draw)
    resizes.observe(element)
    return () => resizes.disconnect()
    // `key` stands for the ranges, which a plugin may give anew on each render.
  }, [item, role, key, lit, hasMark])

  // The pointer is on a range when it is inside one of its boxes or the gaps between them, on its action, or between the two.
  useLayoutEffect(() => {
    const element = item
    if (element === null || drawn.ranges.length === 0) return
    const onMove = (event: PointerEvent) => {
      if (action.current?.contains(event.target as Node)) return
      const box = element.getBoundingClientRect()
      const x = event.clientX - box.left
      const y = event.clientY - box.top
      const inside = (b: Box) =>
        x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height
      const at = drawn.ranges.findIndex(
        ({ boxes }) =>
          boxes.some(inside) ||
          boxes.slice(1).some((below, line) => {
            const gap = gapBetween(boxes[line]!, below)
            return gap !== null && inside(gap)
          }),
      )
      setHovered((shown) => {
        if (at !== -1) return at
        const first = shown === null ? undefined : drawn.ranges[shown]?.boxes[0]
        const onTheWay =
          first !== undefined && inside(towardAction(first, action.current?.offsetWidth ?? 0))
        return onTheWay ? shown : null
      })
    }
    const onLeave = () => setHovered(null)
    element.addEventListener("pointermove", onMove)
    element.addEventListener("pointerleave", onLeave)
    return () => {
      element.removeEventListener("pointermove", onMove)
      element.removeEventListener("pointerleave", onLeave)
    }
  }, [item, drawn])

  const shownAction = hovered === null ? undefined : drawn.ranges[hovered]
  return (
    <>
      {(drawn.ranges.length > 0 || drawn.flash.length > 0) && (
        <div
          className="iv-message-highlights"
          data-text-skip=""
          data-in-bubble={role === "user" || undefined}
        >
          {drawn.ranges.flatMap(({ boxes }, at) =>
            boxes.map((box, line) => (
              <span
                key={`${at}-${line}`}
                ref={placeAt(box)}
                className="iv-message-highlights__box"
                data-hover={hovered === at || undefined}
              />
            )),
          )}
          {drawn.flash.map((box, line) => (
            <span
              key={`flash-${line}`}
              ref={placeAt(box)}
              className="iv-message-highlights__flash"
              data-whole={lit?.light === "message" || undefined}
              onAnimationEnd={() => line === 0 && setLight(null)}
            />
          ))}
          {shownAction?.range.action !== undefined && (
            <span
              ref={(element) => {
                action.current = element
                const first = shownAction.boxes[0]!
                placeAt({ ...first, top: actionTop(first) })(element)
              }}
              className="iv-message-highlights__action"
            >
              <Button
                size="sm"
                icon={shownAction.range.action.icon}
                onClick={() => {
                  const { title, run: act } = shownAction.range.action!
                  setHovered(null)
                  run(shownAction.pluginId, title, act)
                }}
              >
                {shownAction.range.action.title}
              </Button>
            </span>
          )}
        </div>
      )}
      {mark !== undefined && drawn.gutter !== null && (
        <span ref={placeAt(drawn.gutter)} className="iv-message-gutter" data-text-skip="">
          {mark.mark!.run === undefined ? (
            <span className="iv-message-gutter__icon" role="img" aria-label={mark.mark!.label}>
              <Icon name={mark.mark!.icon} size={12} />
            </span>
          ) : (
            <IconButton
              drawn={<Icon name={mark.mark!.icon} size={12} />}
              label={mark.mark!.label}
              size="sm"
              tooltipSide="left"
              // The row of actions holds the same act for the keyboard.
              tabIndex={-1}
              onClick={() => run(mark.pluginId, mark.mark!.label, mark.mark!.run!)}
            />
          )}
        </span>
      )}
    </>
  )
}

const actionTop = (first: Box) => first.top - ACTION_HEIGHT - ACTION_GAP

const towardAction = (first: Box, actionWidth: number): Box => ({
  left: first.left,
  top: actionTop(first),
  width: Math.max(first.width, actionWidth),
  height: ACTION_HEIGHT + ACTION_GAP,
})

// Measured places go through custom properties, which the stylesheet reads.
const placeAt =
  (box: {
    readonly left: number
    readonly top: number
    readonly width?: number
    readonly height?: number
  }) =>
  (element: HTMLElement | null) => {
    if (element === null) return
    element.style.setProperty("--iv-at-left", `${box.left}px`)
    element.style.setProperty("--iv-at-top", `${box.top}px`)
    if (box.width !== undefined) element.style.setProperty("--iv-at-width", `${box.width}px`)
    if (box.height !== undefined) element.style.setProperty("--iv-at-height", `${box.height}px`)
  }

function useRunContributed() {
  const registry = useContext(RegistryContext)
  return (pluginId: string, title: string, run: () => unknown) => {
    void (async () => run())().catch((error: unknown) => {
      console.error(`plugin ${pluginId} ${title} threw`, error)
      notify({ message: `${title} failed.` })
      registry.set(reportPluginFailureAtom, {
        id: pluginId,
        reason: `Its "${title}" threw: ${error instanceof Error ? error.message : String(error)}`,
      })
    })
  }
}

const measure = (
  element: HTMLElement,
  role: "user" | "assistant",
  ranges: ReadonlyArray<OwnedRange>,
  lit: JumpTarget | null,
  hasMark: boolean,
): Drawn => {
  const origin = element.getBoundingClientRect()
  // A row the browser skips has no layout yet; it is measured again once drawn.
  if (origin.height === 0) return NOTHING
  const text = drawnText(element)
  const relative = (rect: DOMRect) => ({
    left: rect.left - origin.left,
    right: rect.right - origin.left,
    top: rect.top - origin.top,
    bottom: rect.bottom - origin.top,
  })
  // Text cut by a line clamp keeps its rects, below the element that cuts it.
  const clip = element.querySelector("[data-text-clip]")?.getBoundingClientRect()
  const isShown = (rect: DOMRect) =>
    clip === undefined || (rect.top + rect.bottom) / 2 <= clip.bottom
  const boxesOf = (range: TextRange) => {
    const at = locateRange(text, range)
    const dom = at && drawnRange(element, at.start, at.end)
    return dom ? lineBoxes(textRects(element, dom).filter(isShown).map(relative)) : []
  }
  const all = drawnRange(element, 0, text.length)
  const first = all?.getClientRects()[0]
  const whole = (): Box[] => {
    const bubble = element.querySelector(".iv-block--bubble, [data-message-frame]")
    const rect = bubble?.getBoundingClientRect() ?? all?.getBoundingClientRect()
    if (rect === undefined) return []
    const r = relative(rect)
    const inset = bubble ? 0 : WHOLE_INSET
    return [
      {
        left: r.left - inset,
        top: r.top - inset,
        width: r.right - r.left + 2 * inset,
        height: r.bottom - r.top + 2 * inset,
      },
    ]
  }
  const bubble = role === "user" ? element.querySelector(".iv-block--bubble") : null
  const gutterLeft =
    (bubble ? relative(bubble.getBoundingClientRect()).left : 0) - GUTTER_SIZE - GUTTER_GAP
  return {
    ranges: ranges.flatMap((owned) => {
      const boxes = boxesOf(owned.range)
      return boxes.length === 0 ? [] : [{ ...owned, boxes }]
    }),
    flash:
      lit === null || lit.light === undefined
        ? []
        : lit.light === "message"
          ? whole()
          : boxesOf(lit.light),
    gutter:
      hasMark && first !== undefined
        ? {
            left: gutterLeft,
            top: Math.round((first.top + first.bottom) / 2 - origin.top - GUTTER_SIZE / 2),
          }
        : null,
  }
}

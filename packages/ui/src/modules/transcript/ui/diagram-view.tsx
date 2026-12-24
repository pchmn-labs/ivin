import { useAtomValue } from "@effect/atom-react"
import type { ThemeScheme } from "@ivin/contracts/theme"
import { paletteColors } from "@ivin/diagram/colors"
import { describeDiagram } from "@ivin/diagram/describe"
import { drawDiagram } from "@ivin/diagram/draw"
import { diagramPage } from "@ivin/diagram/page"
import { IconButton } from "@ivin/kit"
import type { DiagramViewProps } from "@ivin/plugin-api/ui"
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useThemeVersion } from "../../../core/theme/use-theme-version.ts"
import { windowDiagramColorsAtom } from "../../theme/atoms/diagram-colors.ts"
import { savePage } from "../adapters/save-page.ts"
import { useNearView } from "../hooks/use-near-view.ts"
import "./diagram-view.css"

// The drawing is scaled between two steps, so resizing the window does not place the cards at each pixel.
const WIDTH_STEP = 8

const useDrawnWidth = () => {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const element = ref.current!
    const measure = () => {
      const shown = Math.floor(element.clientWidth / WIDTH_STEP) * WIDTH_STEP
      if (shown > 0) setWidth(shown)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

const useScheme = (): ThemeScheme => {
  useThemeVersion()
  const forced = document.documentElement.dataset["theme"]
  if (forced !== undefined) return forced.endsWith("light") ? "light" : "dark"
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

export function DiagramView({ diagram }: DiagramViewProps) {
  const windowColors = useAtomValue(windowDiagramColorsAtom)[useScheme()]
  const colors = useMemo(
    () => (diagram.colors === undefined ? windowColors : paletteColors(diagram.colors)),
    [diagram.colors, windowColors],
  )
  const id = `iv-diagram-${useId().replaceAll(/\W/g, "")}`
  const { ref, width } = useDrawnWidth()
  const frame = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    frame.current!.style.setProperty("--iv-diagram-ground", colors.ground)
  }, [colors.ground])
  const near = useNearView(ref, true)
  const svg = useMemo(
    () => (width === null ? "" : drawDiagram(diagram, width, colors, id).svg),
    [diagram, width, colors, id],
  )
  const words = useMemo(() => describeDiagram(diagram), [diagram])
  return (
    <figure
      ref={frame}
      className="iv-diagram"
      data-testid="diagram"
      data-own={colors.own || undefined}
      data-paused={!near || undefined}
      aria-label={diagram.title}
    >
      <div className="iv-visually-hidden">
        <ul aria-label="Cards">
          {words.cards.map((text, index) => (
            <li key={index}>{text}</li>
          ))}
        </ul>
        {words.links.length > 0 && (
          <ul aria-label="Links">
            {words.links.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        )}
      </div>
      <div ref={ref} className="iv-diagram__drawing" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="iv-diagram__actions">
        <IconButton
          icon="download"
          label="Export as an HTML file"
          size="sm"
          onClick={() => savePage(diagram.title, diagramPage(diagram, colors))}
        />
      </div>
    </figure>
  )
}

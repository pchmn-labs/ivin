import type { Diagram } from "@ivin/contracts/diagram"
import type { DiagramColors } from "./colors.ts"
import { describeDiagram } from "./describe.ts"
import { drawDiagram, escapeHtml } from "./draw.ts"

// The width of a transcript's text at its widest, and of a phone.
export const FULL_WIDTH = 880
const NARROW_WIDTH = 400

const POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`

const items = (lines: ReadonlyArray<string>) =>
  lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")

// Both placements are in the file, and the page's width picks one, as it holds no script.
export const diagramPage = (diagram: Diagram, colors: DiagramColors): string => {
  const wide = drawDiagram(diagram, FULL_WIDTH, colors, "wide")
  const narrow = drawDiagram(diagram, NARROW_WIDTH, colors, "narrow")
  const words = describeDiagram(diagram)
  return `<!doctype html>
<html lang="und"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${POLICY}<title>${escapeHtml(diagram.title)}</title><style>:root{color-scheme:${colors.scheme}}body{margin:0;overflow-x:hidden;background:${colors.ground}}svg{display:block;overflow:visible;width:100%;height:auto;margin:0 auto}.wide svg{max-width:${Math.round(FULL_WIDTH * 1.25)}px}.narrow svg{max-width:${NARROW_WIDTH * 1.2}px}.narrow{display:none}@media(max-width:600px){.wide{display:none}.narrow{display:block}}.words{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}</style></head>
<body><section class="words"><h1>${escapeHtml(diagram.title)}</h1><ul>${items(words.cards)}</ul><ul>${items(words.links)}</ul></section><div class="wide">${wide.svg}</div><div class="narrow">${narrow.svg}</div></body></html>
`
}

export interface PicturePage {
  readonly html: string
  readonly width: number
  readonly height: number
}

// The page ivin takes the agent's picture of.
export const picturePage = (diagram: Diagram, colors: DiagramColors): PicturePage => {
  const { svg, width, height } = drawDiagram(diagram, FULL_WIDTH, colors, "picture", true)
  return {
    width,
    height,
    html: `<!doctype html><meta charset="utf-8">${POLICY}<style>body{margin:0;overflow:hidden;background:${colors.ground}}svg{display:block}</style>${svg}`,
  }
}

import { BODY, MAIN_TITLE, TITLE } from "./card-content.ts"
import type { DiagramColors } from "./colors.ts"
import type { Diagram, DiagramIcon } from "@ivin/contracts/diagram"
import { BAND, LABEL, LABEL_LINE, placeDiagram, type PlacedCard } from "./place.ts"

const ICONS: Record<DiagramIcon, string> = {
  database:
    '<ellipse cx="8" cy="3" rx="6.5" ry="2.5"/><path d="M1.500 3V13C1.500 14.400 4.400 15.500 8 15.500S14.500 14.400 14.500 13V3M1.500 8C1.500 9.400 4.400 10.500 8 10.500S14.500 9.400 14.500 8"/>',
  archive: '<path d="M1 2H15V6H1zM2.500 6V14.500H13.500V6M6 9H10"/>',
  table:
    '<rect x="1" y="1.500" width="14" height="13" rx="2"/><path d="M1 6H15M1 10.200H15M6 6V14.500"/>',
  browser:
    '<rect x="1" y="2" width="14" height="12" rx="2"/><path d="M1 6H15M3.700 4H3.800M6 4H6.100"/>',
  app: '<rect x="1.500" y="1.500" width="5.500" height="5.500" rx="1.500"/><rect x="9" y="1.500" width="5.500" height="5.500" rx="1.500"/><rect x="1.500" y="9" width="5.500" height="5.500" rx="1.500"/><rect x="9" y="9" width="5.500" height="5.500" rx="1.500"/>',
  service:
    '<rect x="1" y="1.500" width="14" height="5.500" rx="1.500"/><rect x="1" y="9" width="14" height="5.500" rx="1.500"/><path d="M4 4.250H4.100M4 11.750H4.100M8 4.250H12M8 11.750H12"/>',
  model:
    '<path d="M8 1C8.500 5.500 10.500 7.500 15 8C10.500 8.500 8.500 10.500 8 15C7.500 10.500 5.500 8.500 1 8C5.500 7.500 7.500 5.500 8 1z"/>',
  file: '<path d="M3 1.500H9.500L13 5V14.500H3zM9.500 1.500V5H13M5.500 8.500H10.500M5.500 11.500H10.500"/>',
  person:
    '<circle cx="8" cy="5" r="3.500"/><path d="M1.500 14.500C2.500 11 5 9.800 8 9.800S13.500 11 14.500 14.500"/>',
}

export const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

const n = (value: number) => Number(value.toFixed(1))

export interface DrawnDiagram {
  readonly svg: string
  readonly width: number
  readonly height: number
}

// The same for every diagram: a style in an SVG applies to the whole page.
const STYLE = `.iv-diagram-flow{fill:none;stroke-width:5;stroke-linecap:round;stroke-dasharray:0 20;animation:iv-diagram-flow 1.4s linear infinite}@keyframes iv-diagram-flow{to{stroke-dashoffset:-20}}.iv-diagram-arrow{display:none}@media(prefers-reduced-motion:reduce){.iv-diagram-flow{animation:none}.iv-diagram-arrow{display:inline}}`

// `id` keeps the names of the gradients apart from those of the other diagrams of the page.
// `still`: for a picture, where an arrow says the direction the dots cannot show.
export const drawDiagram = (
  diagram: Diagram,
  width: number,
  colors: DiagramColors,
  id: string,
  still = false,
): DrawnDiagram => {
  const { height, cards, links, labels } = placeDiagram(diagram, width)
  const c = colors
  const dark = c.scheme === "dark"
  const categories = [
    ...new Set(
      diagram.cards.flatMap((card) => (card.lines ?? []).flatMap(({ category }) => category ?? [])),
    ),
  ]
  const colorOf = (category: string) =>
    c.categories[categories.indexOf(category) % c.categories.length]!

  const drawCard = ({ card, content, ...box }: PlacedCard) => {
    const main = card.main === true
    const ink = main ? c.onAccent : c.text
    const muted = main ? c.onAccent : c.muted
    const place = `x="${n(box.x)}" y="${n(box.y)}" width="${n(box.width)}" height="${n(box.height)}"`
    const parts = main
      ? [`<rect ${place} rx="18" fill="url(#${id}-main)" filter="url(#${id}-lift)"/>`]
      : [
          `<rect ${place} rx="14" fill="${c.card}" stroke="${c.border}" filter="url(#${id}-shadow)"/>`,
        ]
    if (!main && card.icon !== undefined)
      parts.push(
        `<rect x="${n(box.x + 14)}" y="${n(box.y + 14)}" width="30" height="30" rx="9" fill="${c.tile}"/>`,
        `<g transform="translate(${n(box.x + 21)} ${n(box.y + 21)})" fill="none" stroke="${c.accent}" stroke-width="1.500" stroke-linejoin="round" stroke-linecap="round">${ICONS[card.icon]}</g>`,
      )
    if (content.steps.length > 1)
      parts.push(
        `<path d="M${n(box.x + 34)} ${n(box.y + content.steps[0]!)}V${n(box.y + content.steps.at(-1)!)}" stroke="${ink}" stroke-opacity=".35" stroke-width="1.500"/>`,
      )
    content.steps.forEach((y, i) =>
      parts.push(
        `<circle cx="${n(box.x + 34)}" cy="${n(box.y + y)}" r="11" fill="${c.onAccent}"/>`,
        `<text x="${n(box.x + 34)}" y="${n(box.y + y + 4.3)}" text-anchor="middle" font-size="12" font-weight="700" fill="${c.accent}">${i + 1}</text>`,
      ),
    )
    for (const { category, y } of content.dots)
      parts.push(
        `<circle cx="${n(box.x + (main ? 29 : 21))}" cy="${n(box.y + y)}" r="4.500" fill="${colorOf(category)}"${main ? ` stroke="${c.onAccent}" stroke-width="1.500"` : ""}/>`,
      )
    for (const { role, text, x, y } of content.texts) {
      const font = role === "title" ? (main ? MAIN_TITLE : TITLE) : BODY
      parts.push(
        `<text x="${n(box.x + x)}" y="${n(box.y + y)}" font-size="${font.size}"${font.bold === true ? ' font-weight="600"' : ""} fill="${role === "text" ? muted : ink}">${escapeHtml(text)}</text>`,
      )
    }
    return parts.join("")
  }

  const bands = links.map(
    ({ link, path }) =>
      `<path d="${path}" stroke="${c.band}" stroke-width="${BAND}"${link.dashed === true ? ' stroke-dasharray="12 8"' : ' stroke-linecap="round"'}/>`,
  )
  const dots = links.map(
    ({ path }) =>
      `<path class="iv-diagram-flow" d="${path}" stroke="${c.accent}"${still ? ' style="animation:none"' : ""}/>`,
  )
  // With no motion the dots do not say where a link goes.
  const arrows = links.map(
    ({ end }) =>
      `<path class="iv-diagram-arrow" d="M-13 -8L0 0L-13 8z" transform="translate(${n(end.x)} ${n(end.y)}) rotate(${end.angle})" fill="${c.accent}"${still ? ' style="display:inline"' : ""}/>`,
  )
  const main = cards.find(({ card }) => card.main === true)
  const glow =
    main === undefined
      ? ""
      : `<ellipse cx="${n(main.x + main.width / 2)}" cy="${n(main.y + main.height / 2)}" rx="${n(main.width * 0.74)}" ry="${n(main.height * 0.62)}" fill="url(#${id}-glow)"/>`
  const written = labels.map(
    ({ x, y, width: w, height: h, lines }) =>
      `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="6" fill="${c.ground}" fill-opacity=".92"/>${lines
        .map(
          (line, i) =>
            `<text x="${n(x + w / 2)}" y="${n(y + 13 + i * LABEL_LINE)}" text-anchor="middle" font-size="${LABEL.size}" fill="${c.muted}">${escapeHtml(line)}</text>`,
        )
        .join("")}`,
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" font-family="-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', sans-serif"><style>${STYLE}</style><defs><linearGradient id="${id}-main" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c.accentLight}"/><stop offset="1" stop-color="${c.accent}"/></linearGradient><radialGradient id="${id}-glow"><stop stop-color="${c.accent}" stop-opacity=".2"/><stop offset="1" stop-color="${c.accent}" stop-opacity="0"/></radialGradient><filter id="${id}-shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="${c.shadow}" flood-opacity="${dark ? 0.3 : 0.09}"/></filter><filter id="${id}-lift" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="10" stdDeviation="13" flood-color="${c.accent}" flood-opacity="${dark ? 0.22 : 0.3}"/></filter></defs>${glow}<g fill="none">${bands.join("")}</g>${dots.join("")}${arrows.join("")}${cards.map(drawCard).join("")}${written.join("")}</svg>`
  return { svg, width, height }
}

import { Schema } from "effect"
import { contrastOf, MIN_CONTRAST } from "./theme-colors.ts"

export const DiagramIcon = Schema.Literals([
  "database",
  "archive",
  "table",
  "browser",
  "app",
  "service",
  "model",
  "file",
  "person",
])
export type DiagramIcon = typeof DiagramIcon.Type

export const DiagramLine = Schema.Struct({
  text: Schema.String,
  // Lines of one category have the same colour in every card.
  category: Schema.optionalKey(Schema.String),
})
export type DiagramLine = typeof DiagramLine.Type

export const DiagramCard = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  icon: Schema.optionalKey(DiagramIcon),
  text: Schema.optionalKey(Schema.String),
  lines: Schema.optionalKey(Schema.Array(DiagramLine)),
  main: Schema.optionalKey(Schema.Boolean),
  steps: Schema.optionalKey(Schema.Array(Schema.String)),
})
export type DiagramCard = typeof DiagramCard.Type

export const DiagramLink = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  label: Schema.optionalKey(Schema.String),
  dashed: Schema.optionalKey(Schema.Boolean),
})
export type DiagramLink = typeof DiagramLink.Type

// Each written #rrggbb.
export const DiagramPalette = Schema.Struct({
  background: Schema.String,
  text: Schema.String,
  accent: Schema.String,
})
export type DiagramPalette = typeof DiagramPalette.Type

export const Diagram = Schema.Struct({
  title: Schema.String,
  cards: Schema.Array(DiagramCard),
  links: Schema.Array(DiagramLink),
  // The window's theme colours it when left out.
  colors: Schema.optionalKey(DiagramPalette),
})
export type Diagram = typeof Diagram.Type

export const DIAGRAM_LIMITS = {
  cards: 12,
  links: 24,
  lines: 8,
  steps: 8,
  title: 80,
  text: 240,
  line: 80,
  category: 40,
  step: 100,
  label: 60,
} as const

export type DiagramCheck =
  | { readonly ok: true; readonly diagram: Diagram }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> }

type Check = (value: unknown, path: string) => ReadonlyArray<string>

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const text =
  (max: number): Check =>
  (value, path) => {
    if (typeof value !== "string" || value.trim() === "") return [`${path} must be a text.`]
    return value.length > max
      ? [`${path} has ${value.length} characters; the limit is ${max}.`]
      : []
  }

const flag: Check = (value, path) =>
  typeof value === "boolean" ? [] : [`${path} must be true or false.`]

const icon: Check = (value, path) =>
  DiagramIcon.literals.some((name) => name === value)
    ? []
    : [`${path} must be one of ${DiagramIcon.literals.join(", ")}.`]

const list =
  (max: number, item: Check): Check =>
  (value, path) => {
    if (!Array.isArray(value)) return [`${path} must be a list.`]
    return value.length > max
      ? [`${path} has ${value.length} entries; the limit is ${max}.`]
      : value.flatMap((one, i) => item(one, `${path}[${i}]`))
  }

const object =
  (needed: Record<string, Check>, others: Record<string, Check>): Check =>
  (value, path) => {
    const at = (key: string) => (path === "" ? key : `${path}.${key}`)
    if (!isObject(value)) return [`${path || "The diagram"} must be an object.`]
    const known = { ...needed, ...others }
    return [
      ...Object.keys(needed)
        .filter((key) => value[key] === undefined)
        .map((key) => `${at(key)} is missing.`),
      ...Object.entries(value).flatMap(([key, field]) => {
        if (!Object.hasOwn(known, key))
          return [`${at(key)} is not a field; the fields are ${Object.keys(known).join(", ")}.`]
        return field === undefined ? [] : known[key]!(field, at(key))
      }),
    ]
  }

const color: Check = (value, path) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? []
    : [`${path} must be a colour written #rrggbb.`]

const shape = object(
  {
    title: text(DIAGRAM_LIMITS.title),
    cards: list(
      DIAGRAM_LIMITS.cards,
      object(
        { id: text(DIAGRAM_LIMITS.title), title: text(DIAGRAM_LIMITS.title) },
        {
          icon,
          text: text(DIAGRAM_LIMITS.text),
          lines: list(
            DIAGRAM_LIMITS.lines,
            object(
              { text: text(DIAGRAM_LIMITS.line) },
              { category: text(DIAGRAM_LIMITS.category) },
            ),
          ),
          main: flag,
          steps: list(DIAGRAM_LIMITS.steps, text(DIAGRAM_LIMITS.step)),
        },
      ),
    ),
  },
  {
    colors: object({ background: color, text: color, accent: color }, {}),
    links: list(
      DIAGRAM_LIMITS.links,
      object(
        { from: text(DIAGRAM_LIMITS.title), to: text(DIAGRAM_LIMITS.title) },
        { label: text(DIAGRAM_LIMITS.label), dashed: flag },
      ),
    ),
  },
)

const relations = ({ cards, links, colors }: Diagram): ReadonlyArray<string> => {
  const ids = cards.map(({ id }) => id)
  const main = cards.findIndex((card) => card.main === true)
  return [
    ...(colors !== undefined && contrastOf(colors.text, colors.background) < MIN_CONTRAST
      ? [
          `colors.text is too close to colors.background to be read; the contrast must be at least ${MIN_CONTRAST}.`,
        ]
      : []),
    ...(cards.length === 0 ? ["cards must hold at least one card."] : []),
    ...cards.flatMap((card, i) => [
      ...(ids.indexOf(card.id) < i ? [`cards[${i}].id is already the id of another card.`] : []),
      ...(card.main === true && i !== main ? [`cards[${i}].main: only one card can be main.`] : []),
      ...(card.main !== true && card.icon === undefined ? [`cards[${i}].icon is missing.`] : []),
      ...(card.main !== true && card.steps !== undefined
        ? [`cards[${i}].steps: only the main card can have steps.`]
        : []),
      ...(card.text !== undefined && card.lines !== undefined
        ? [`cards[${i}].lines: a card has a text or lines, not both.`]
        : []),
    ]),
    ...links.flatMap(({ from, to }, i) => [
      ...(ids.includes(from) ? [] : [`links[${i}].from names no card: "${from}".`]),
      ...(ids.includes(to) ? [] : [`links[${i}].to names no card: "${to}".`]),
      ...(from === to ? [`links[${i}].to is the card the link comes from.`] : []),
    ]),
  ]
}

export const checkDiagram = (value: unknown): DiagramCheck => {
  const problems = shape(value, "")
  if (problems.length > 0) return { ok: false, problems }
  const given = value as Omit<Diagram, "links"> & Partial<Pick<Diagram, "links">>
  const diagram: Diagram = { ...given, links: given.links ?? [] }
  const wrong = relations(diagram)
  return wrong.length > 0 ? { ok: false, problems: wrong } : { ok: true, diagram }
}

export class DiagramRefused extends Schema.TaggedError<DiagramRefused>()("DiagramRefused", {
  problems: Schema.Array(Schema.String),
}) {}

export const DrawnDiagram = Schema.Struct({
  // A PNG in base64; null when ivin runs with no window to draw it in.
  picture: Schema.NullOr(Schema.String),
  // The diagram as a web page of its own, with no script and nothing to fetch.
  html: Schema.String,
})
export type DrawnDiagram = typeof DrawnDiagram.Type

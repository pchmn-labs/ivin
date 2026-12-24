import type { Diagram } from "@ivin/contracts/diagram"
import { expect, test } from "vitest"
import { BODY, MAIN_TITLE, TITLE } from "./card-content.ts"
import { placeDiagram, type Box, type Placement } from "./place.ts"
import { textWidth } from "./wrap-text.ts"

const dailyReport: Diagram = {
  title: "The daily sales report",
  cards: [
    {
      id: "returns",
      title: "Returns archive",
      icon: "archive",
      lines: [
        { text: "Parcel", category: "parcels" },
        { text: "Refund", category: "refunds" },
      ],
    },
    {
      id: "shop",
      title: "ShopDB",
      icon: "database",
      lines: [
        { text: "Parcel", category: "parcels" },
        { text: "Refund", category: "refunds" },
        { text: "Coupon", category: "coupons" },
      ],
    },
    {
      id: "report",
      title: "Daily report",
      main: true,
      steps: ["groups by country", "adds up the totals", "rounds the prices", "flags the gaps"],
    },
    { id: "sales", title: "daily_sales", icon: "table", text: "one row per country and day" },
    { id: "refunds", title: "refund_totals", icon: "table", text: "one row per product" },
  ],
  links: [
    { from: "returns", to: "report" },
    { from: "shop", to: "report" },
    { from: "report", to: "sales" },
    { from: "report", to: "refunds" },
  ],
}

const payment: Diagram = {
  title: "Paying for a basket",
  cards: [
    { id: "page", title: "Checkout page", icon: "browser", text: "lists the basket" },
    { id: "app", title: "Shop app", icon: "app", text: "works out the price and the delivery" },
    {
      id: "payment",
      title: "Payment service",
      main: true,
      steps: ["reserves the amount", "emails the receipt"],
    },
    { id: "ledger", title: "Ledger", icon: "database", text: "every payment made" },
    { id: "risk", title: "Risk score", icon: "model", text: "rates each order" },
  ],
  links: [
    { from: "page", to: "app", label: "basket" },
    { from: "app", to: "page", label: "receipt" },
    { from: "app", to: "payment", label: "asks to pay" },
    { from: "payment", to: "app", label: "confirms the payment" },
    { from: "app", to: "payment", label: "order cancelled: refunds it", dashed: true },
    { from: "payment", to: "ledger", label: "writes" },
    { from: "payment", to: "risk", label: "checks" },
  ],
}

const longNames: Diagram = {
  title: "Long names",
  cards: [
    {
      id: "a",
      title: "AClassNameThatNeverEndsBecauseNobodyStoppedItWhileTheyStillCould",
      icon: "service",
      lines: [{ text: "customer.addresses.primary.normalized.postal_code_with_extension" }],
    },
    {
      id: "b",
      title: "A title that is a whole sentence and runs over several lines",
      icon: "person",
      text: "averyveryveryverylongwordwithoutanyspaceinsidethatmustbebrokensomewhere",
    },
    { id: "c", title: "主要サービス 数据库", main: true, steps: ["🚀 launch"] },
    { id: "d", title: "X", icon: "table" },
  ],
  links: [
    { from: "a", to: "c", label: "averyverylonglabelwithoutspaces" },
    { from: "b", to: "c" },
    { from: "c", to: "d", label: "a label of several words here" },
    { from: "d", to: "a", label: "back to the start" },
  ],
}

const numbered = (title: string, links: ReadonlyArray<readonly [number, number]>): Diagram => ({
  title,
  cards: Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, title: `Stage ${i}`, icon: "file" })),
  links: links.map(([from, to]) => ({ from: `${from}`, to: `${to}` })),
})

const diagrams: ReadonlyArray<Diagram> = [
  dailyReport,
  payment,
  longNames,
  { title: "One card", cards: [{ id: "a", title: "Alone", icon: "file" }], links: [] },
  numbered(
    "Chain of twelve",
    Array.from({ length: 11 }, (_, i) => [i, i + 1] as const),
  ),
  numbered(
    "Hub of twelve",
    Array.from({ length: 11 }, (_, i) => [0, i + 1] as const),
  ),
  numbered("Twelve with links back", [
    [0, 2],
    [1, 2],
    [2, 3],
    [2, 4],
    [4, 5],
    [4, 6],
    [5, 8],
    [6, 8],
    [8, 9],
    [9, 10],
    [11, 2],
    [10, 11],
    [8, 4],
    [10, 0],
  ]),
]

const cases = diagrams.flatMap((diagram) =>
  [320, 400, 560, 720, 880].map((width) => ({ diagram, width, title: diagram.title })),
)

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// Points along a path of M, L, Q and C commands.
const pointsOf = (path: string) => {
  const points: { x: number; y: number }[] = []
  let from = { x: 0, y: 0 }
  for (const [, command, numbers] of path.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const values = numbers!
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    const stops = [from]
    for (let i = 0; i < values.length; i += 2) stops.push({ x: values[i]!, y: values[i + 1]! })
    if (!["M", "L", "Q", "C"].includes(command!) || values.length % 2 !== 0)
      throw new Error(`Cannot follow ${command}`)
    if (command !== "M")
      for (let step = 1; step <= 40; step++) {
        let left = stops
        while (left.length > 1)
          left = left.slice(1).map((to, i) => ({
            x: left[i]!.x + ((to.x - left[i]!.x) * step) / 40,
            y: left[i]!.y + ((to.y - left[i]!.y) * step) / 40,
          }))
        points.push(left[0]!)
      }
    from = stops.at(-1)!
  }
  return points
}

const isInside = ({ x, y }: { x: number; y: number }, box: Box, margin: number) =>
  x > box.x + margin &&
  x < box.x + box.width - margin &&
  y > box.y + margin &&
  y < box.y + box.height - margin

const inPicture = (box: Box, { width, height }: Placement) =>
  box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height

test.each(cases)("$title at $width px: the texts stay in their card", ({ diagram, width }) => {
  for (const { card, content, ...box } of placeDiagram(diagram, width).cards)
    for (const { role, text, x, y } of content.texts) {
      const font = role === "title" ? (card.main === true ? MAIN_TITLE : TITLE) : BODY
      expect(x + textWidth(text, font), text).toBeLessThanOrEqual(box.width)
      expect(y, text).toBeLessThan(box.height)
    }
})

test.each(cases)("$title at $width px: cards and labels are apart", ({ diagram, width }) => {
  const placement = placeDiagram(diagram, width)
  const boxes: Box[] = [...placement.cards, ...placement.labels]
  expect(placement.cards).toHaveLength(diagram.cards.length)
  for (const [i, box] of boxes.entries()) {
    expect(inPicture(box, placement), `box ${i}`).toBe(true)
    for (const [j, other] of boxes.entries())
      if (j > i) expect(overlap(box, other), `boxes ${i} and ${j}`).toBe(false)
  }
})

test.each(cases)("$title at $width px: no link runs over a card", ({ diagram, width }) => {
  const { links, cards } = placeDiagram(diagram, width)
  expect(links).toHaveLength(diagram.links.length)
  for (const { link, path } of links)
    for (const card of cards)
      expect(
        // A link ends at the edge of its card.
        pointsOf(path).some((point) => isInside(point, card, 6)),
        `${link.from} to ${link.to} over ${card.card.title}`,
      ).toBe(false)
})

test("the cards go in 2 to 4 columns, and one on another in a narrow place", () => {
  const columns = (diagram: Diagram, width: number) =>
    new Set(placeDiagram(diagram, width).cards.map((card) => Math.round(card.x + card.width / 2)))
      .size
  expect(columns(dailyReport, 880)).toBe(3)
  expect(columns(dailyReport, 400)).toBe(1)
  for (const diagram of diagrams) expect(columns(diagram, 880)).toBeLessThanOrEqual(4)
})

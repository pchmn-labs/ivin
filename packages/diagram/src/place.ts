import { layContent, minWidth, naturalWidth, type CardContent } from "./card-content.ts"
import { columnChoices, MAX_COLUMNS, orderSlots } from "./columns.ts"
import type { Diagram, DiagramCard, DiagramLink } from "@ivin/contracts/diagram"
import { spread } from "./spread.ts"
import { textWidth, wrapText, type Font } from "./wrap-text.ts"

export const LABEL: Font = { size: 12 }
export const LABEL_LINE = 16
export const BAND = 10

export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}
export interface PlacedCard extends Box {
  readonly card: DiagramCard
  readonly content: CardContent
}
export interface PlacedLink {
  readonly link: DiagramLink
  readonly path: string
  readonly end: { readonly x: number; readonly y: number; readonly angle: number }
}
export interface PlacedLabel extends Box {
  readonly lines: ReadonlyArray<string>
}
export interface Placement {
  readonly width: number
  readonly height: number
  readonly cards: ReadonlyArray<PlacedCard>
  readonly links: ReadonlyArray<PlacedLink>
  readonly labels: ReadonlyArray<PlacedLabel>
}

type Point = readonly [number, number]
type Side = "left" | "right"

const EDGE = 16
const TOP = 22
const BOTTOM = 30
const STACK_GAP = 34
const MAX_STACK_GAP = 64
const GAP = 72
const MIN_GAP = 46
const MAX_GAP = 104
const MAX_CARD = 270
const PASS_HEIGHT = 14
const LANE = 15
const FIRST_LANE = 18
const MAX_LANES = 4
const MAX_LABEL = 104
// Below it, cards side by side would be too narrow to read.
const MIN_COLUMNS_WIDTH = 520

interface Label {
  readonly lines: ReadonlyArray<string>
  readonly width: number
  readonly height: number
}
const labelOf = ({ label }: DiagramLink, width = MAX_LABEL): Label | null => {
  if (label === undefined) return null
  const lines = wrapText(label, width, LABEL)
  return {
    lines,
    width: Math.ceil(Math.max(...lines.map((line) => textWidth(line, LABEL)))) + 10,
    height: lines.length * LABEL_LINE + 2,
  }
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)
const n = (value: number) => Number(value.toFixed(1))

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

const curvePoint = ([x1, y1]: Point, [x2, y2]: Point, t: number): Point => {
  const bend = (x2 - x1) * 0.55
  const at = (a: number, b: number, c: number, d: number) =>
    (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d
  return [at(x1, x1 + bend, x2 - bend, x2), at(y1, y1, y2, y2)]
}
const curve = ([x1, y1]: Point, [x2, y2]: Point) => {
  const bend = (x2 - x1) * 0.55
  return `C${n(x1 + bend)} ${n(y1)} ${n(x2 - bend)} ${n(y2)} ${n(x2)} ${n(y2)}`
}

// One arrival or departure of a link on the side of a card, or where it enters or leaves a passed column.
interface Port {
  readonly slot: string
  readonly side: Side
  readonly pitch: number
  readonly far: string
  readonly link: number
  // A link along the column leaves or arrives nearer the end of the card it goes toward.
  readonly lean: number
  y: number
}

const fitWidths = (
  natural: ReadonlyArray<number>,
  least: ReadonlyArray<number>,
  room: number,
): ReadonlyArray<number> | null => {
  const total = sum(natural)
  if (total <= room) {
    const grow = Math.min(room / total, 1.18)
    return natural.map((width) => Math.min(width * grow, Math.max(width, MAX_CARD)))
  }
  if (sum(least) > room) return null
  const spare = sum(natural.map((width, i) => width - least[i]!))
  return natural.map((width, i) => width - ((width - least[i]!) * (total - room)) / spare)
}

const arrange = (
  { cards, links }: Diagram,
  { columns, order, slots, paths }: Ordering,
  width: number,
): (Placement & { readonly score: number }) | null => {
  const card = new Map(cards.map((one) => [one.id, one]))
  const last = order.length - 1
  const position = new Map(
    order.flatMap((column, c) => column.map((key, i) => [key, { c, i }] as const)),
  )
  const at = (key: string) => position.get(key)!

  // A link inside a column goes straight between neighbours, else along a lane beside the column.
  const isInside = (path: ReadonlyArray<string>) =>
    path.length === 2 && at(path[0]!).c === at(path[1]!).c
  const straight = new Map<string, number[]>()
  const lanes: Array<{
    link: number
    c: number
    side: Side
    from: number
    to: number
    lane: number
  }> = []
  const roomFor = order.length === 1 ? 3 : 2
  paths.forEach((path, link) => {
    if (!isInside(path)) return
    const { c, i: from } = at(path[0]!)
    const { i: to } = at(path[1]!)
    const key = `${c} ${Math.min(from, to)}`
    const between = straight.get(key) ?? []
    if (Math.abs(from - to) === 1 && between.length < roomFor) {
      straight.set(key, [...between, link])
      return
    }
    const side = last === 0 ? (from < to ? "right" : "left") : c === 0 ? "left" : "right"
    lanes.push({ link, c, side, from, to, lane: 0 })
  })
  const span = ({ from, to }: { from: number; to: number }) => Math.abs(from - to)
  for (const one of lanes.toSorted((a, b) => span(a) - span(b))) {
    const near = lanes.filter(
      (other) =>
        other !== one &&
        other.lane > 0 &&
        other.c === one.c &&
        other.side === one.side &&
        Math.min(other.from, other.to) < Math.max(one.from, one.to) &&
        Math.max(other.from, other.to) > Math.min(one.from, one.to),
    )
    let lane = 1
    while (near.some((other) => other.lane === lane)) lane += 1
    one.lane = Math.min(lane, MAX_LANES)
  }
  const laneRoom = (c: number, side: Side) => {
    const used = lanes.filter((one) => one.c === c && one.side === side).map(({ lane }) => lane)
    return used.length === 0 ? 0 : FIRST_LANE + (Math.max(...used) - 1) * LANE + 8
  }

  const hopLabel = links.map((link) => labelOf(link))
  const gapOf = (path: ReadonlyArray<string>) => Math.min(at(path[0]!).c, at(path[1]!).c)
  const gapNeeds = order.slice(1).map((_, c) => {
    const labels = paths.flatMap((path, link) =>
      isInside(path) || gapOf(path) !== c || hopLabel[link] === null
        ? []
        : [hopLabel[link]!.width + 16],
    )
    return {
      min: Math.max(MIN_GAP, ...labels),
      wish: Math.max(GAP, ...labels),
      lanes: laneRoom(c, "right"),
    }
  })
  const margins = [EDGE + laneRoom(0, "left"), EDGE + laneRoom(last, "right")] as const
  const widest = (widthOf: (one: DiagramCard) => number) =>
    columns.map((column) => Math.max(...column.map((id) => widthOf(card.get(id)!))))
  const [natural, least] = [widest(naturalWidth), widest(minWidth)]
  const inner = width - margins[0] - margins[1]
  const roomWith = (gap: "min" | "wish") =>
    inner - sum(gapNeeds.map((need) => need[gap] + need.lanes))
  const widths =
    last === 0
      ? [Math.min(inner, 360)]
      : fitWidths(
          natural,
          least,
          sum(natural) <= roomWith("wish") ? roomWith("wish") : roomWith("min"),
        )
  if (widths === null) return null
  const left = inner - sum(widths) - sum(gapNeeds.map((need) => need.min + need.lanes))
  const wanted = sum(gapNeeds.map(({ min, wish }) => Math.max(MAX_GAP, wish) - min))
  const share = wanted === 0 ? 0 : Math.min(1, left / wanted)
  const gaps = gapNeeds.map(
    ({ min, wish, lanes: beside }) => min + (Math.max(MAX_GAP, wish) - min) * share + beside,
  )
  const start = margins[0] + (inner - sum(widths) - sum(gaps)) / 2
  const xs = widths.map((_, c) => start + sum(widths.slice(0, c)) + sum(gaps.slice(0, c)))

  const ports: Port[] = []
  const hops: Array<{
    link: number
    first: boolean
    last: boolean
    a: Port
    b: Port
    label: Label | null
  }> = []
  const port = (slot: string, side: Side, far: string, link: number, pitch: number, lean = 0) => {
    const made: Port = { slot, side, far, link, pitch, lean, y: 0 }
    ports.push(made)
    return made
  }
  paths.forEach((path, link) => {
    if (isInside(path)) return
    path.slice(1).forEach((to, i) => {
      const from = path[i]!
      const right = at(to).c > at(from).c
      const label = i === 0 ? hopLabel[link]! : null
      const pitch = label === null ? 24 : label.height + 20
      hops.push({
        link,
        first: i === 0,
        last: i === path.length - 2,
        label,
        a: port(from, right ? "right" : "left", to, link, pitch),
        b: port(to, right ? "left" : "right", from, link, pitch),
      })
    })
  })
  const laneHops = lanes.map((one) => {
    const [from, to] = paths[one.link]!
    const lean = Math.sign(one.to - one.from)
    return {
      ...one,
      a: port(from!, one.side, to!, one.link, 20, lean),
      b: port(to!, one.side, from!, one.link, 20, -lean),
    }
  })
  const portsOf = (slot: string, side: Side) =>
    ports.filter((one) => one.slot === slot && one.side === side)

  const contents = new Map<string, CardContent>()
  const heights = new Map<string, number>()
  order.forEach((column, c) => {
    for (const key of column) {
      const slot = slots.get(key)!
      if (slot.kind === "pass") {
        heights.set(key, PASS_HEIGHT)
        continue
      }
      const content = layContent(card.get(slot.id)!, widths[c]!)
      contents.set(key, content)
      const sides = (["left", "right"] as const).map(
        (side) => sum(portsOf(key, side).map(({ pitch }) => pitch)) + 16,
      )
      heights.set(key, Math.max(content.height, ...sides))
    }
  })
  const heightOf = (key: string) => heights.get(key)!

  const straightLabels = new Map<number, Label | null>()
  for (const [key, between] of straight) {
    const room = widths[Number(key.split(" ")[0])]! / between.length
    for (const link of between)
      straightLabels.set(
        link,
        labelOf(
          links[link]!,
          Math.min(MAX_LABEL + 20, room - (between.length === 1 ? room / 2 : 0) - 24),
        ),
      )
  }
  const laneRows = new Map<string, Array<{ link: number; label: Label }>>()
  for (const { link, c, to, from } of lanes) {
    const label = labelOf(links[link]!, 150)
    if (label === null) continue
    const key = `${c} ${from < to ? to - 1 : to}`
    laneRows.set(key, [...(laneRows.get(key) ?? []), { link, label }])
  }
  const stackGaps = order.map((column, c) => {
    const free = Math.max(
      ...order.map((one) => sum(one.map(heightOf)) + STACK_GAP * (one.length - 1)),
    )
    const spare = (free - sum(column.map(heightOf))) / Math.max(column.length, 1)
    return column.slice(1).map((_, i) => {
      const key = `${c} ${i}`
      const direct = straight.get(key) ?? []
      const rows = laneRows.get(key) ?? []
      const labels = direct.map((link) => (straightLabels.get(link)?.height ?? 0) + 18)
      return (
        Math.max(
          direct.length > 0 ? 40 : Math.min(Math.max(STACK_GAP, spare), MAX_STACK_GAP),
          ...labels,
        ) + sum(rows.map(({ label }) => label.height + 6))
      )
    })
  })

  const tops = new Map<string, number>()
  order.forEach((column, c) => {
    const total = sum(column.map(heightOf)) + sum(stackGaps[c]!)
    column.forEach((key, i) =>
      tops.set(
        key,
        sum(column.slice(0, i).map(heightOf)) + sum(stackGaps[c]!.slice(0, i)) - total / 2,
      ),
    )
  })
  const middle = (key: string) => tops.get(key)! + heightOf(key) / 2
  const centred = new Map([...tops.keys()].map((key) => [key, middle(key)]))
  for (let round = 0; round < 6; round += 1)
    for (const column of round % 2 === 0 ? order : order.toReversed()) {
      const c = order.indexOf(column)
      const near = column.map((key) => {
        const others = hops.flatMap(({ a, b }) =>
          a.slot === key ? [b.slot] : b.slot === key ? [a.slot] : [],
        )
        // Its first place counts as one link, or a chain of cards would slide further down at each column.
        return (centred.get(key)! + sum(others.map(middle))) / (others.length + 1)
      })
      const wantedTops = column.map((key, i) => near[i]! - heightOf(key) / 2)
      const distances = column.slice(1).map((_, i) => heightOf(column[i]!) + stackGaps[c]![i]!)
      spread(wantedTops, distances).forEach((y, i) => tops.set(column[i]!, y))
    }

  const groups = [...tops.keys()].flatMap((slot) =>
    (["left", "right"] as const).map((side) =>
      portsOf(slot, side).toSorted(
        (a, b) => a.lean - b.lean || middle(a.far) - middle(b.far) || a.link - b.link,
      ),
    ),
  )
  const portDistances = (group: ReadonlyArray<Port>) =>
    group.slice(1).map((one, i) => (one.pitch + group[i]!.pitch) / 2)
  const portRange = (group: ReadonlyArray<Port>): readonly [number, number] => {
    const top = tops.get(group[0]!.slot)!
    const height = heightOf(group[0]!.slot)
    const edge = Math.min(20, height / 2)
    return [top + edge, top + height - edge]
  }
  for (const group of groups) {
    if (group.length === 0) continue
    const slot = group[0]!.slot
    const total = sum(group.map(({ pitch }) => pitch))
    const ends = total / group.length
    let before = ends / 2
    for (const one of group) {
      one.y = tops.get(slot)! + (heightOf(slot) * (before + one.pitch / 2)) / (total + ends)
      before += one.pitch
    }
  }
  const pairs = new Map<string, number>()
  const pairOf = ({ a, b }: { a: Port; b: Port }) => [a.slot, b.slot].toSorted().join(" ")
  for (const hop of hops) pairs.set(pairOf(hop), (pairs.get(pairOf(hop)) ?? 0) + 1)
  const levelled = hops.filter((hop) => hop.label !== null || pairs.get(pairOf(hop))! > 1)
  for (let round = 0; round < 24 && levelled.length > 0; round += 1) {
    for (const { a, b } of levelled) a.y = b.y = (a.y + b.y) / 2
    for (const group of groups) {
      if (group.length === 0) continue
      spread(
        group.map(({ y }) => y),
        portDistances(group),
        portRange(group),
      ).forEach((y, i) => (group[i]!.y = y))
    }
  }

  const boxes = new Map(
    [...tops].map(([key, y]) => {
      const { c } = at(key)
      return [key, { x: xs[c]!, y, width: widths[c]!, height: heightOf(key) }] as const
    }),
  )
  const pointOf = ({ slot, side, y }: Port): Point => {
    const box = boxes.get(slot)!
    return [side === "left" ? box.x : box.x + box.width, y]
  }
  const labels: PlacedLabel[] = []
  const placed: Array<PlacedLink | undefined> = links.map(() => undefined)
  paths.forEach((path, link) => {
    if (isInside(path)) return
    const own = hops.filter((hop) => hop.link === link)
    const drawn = own.map(
      ({ a, b }, i) =>
        `${i === 0 ? "M" : "L"}${pointOf(a).map(n).join(" ")}${curve(pointOf(a), pointOf(b))}`,
    )
    const end = own.at(-1)!.b
    const [x, y] = pointOf(end)
    placed[link] = {
      link: links[link]!,
      path: drawn.join(""),
      end: { x, y, angle: end.side === "left" ? 0 : 180 },
    }
  })
  let crowded = 0
  const samples = hops.map(({ a, b }) =>
    Array.from({ length: 21 }, (_, i) => curvePoint(pointOf(a), pointOf(b), i / 20)),
  )
  hops.forEach(({ a, b, label }, own) => {
    if (label === null) return
    const [from, to] = [pointOf(a), pointOf(b)]
    const flat = Math.abs(from[1] - to[1]) < 10
    const boxAt = ([x, y]: Point): Box => ({
      ...label,
      x: x - label.width / 2,
      y: y - label.height / 2,
    })
    const away = BAND / 2 + 2 + label.height / 2
    const middlePoint = curvePoint(from, to, 0.5)
    const [low, high] = [Math.min(from[0], to[0]) + 4, Math.max(from[0], to[0]) - 4]
    const choices: Array<readonly [number, Box]> = [
      ...(flat
        ? ([
            [0, boxAt([middlePoint[0], middlePoint[1] - away])],
            [3, boxAt([middlePoint[0], middlePoint[1] + away])],
          ] as const)
        : []),
      ...[0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74].map((t) => {
        const box = boxAt(curvePoint(from, to, t))
        const x = Math.max(low, Math.min(high - box.width, box.x))
        return [6 + Math.abs(t - 0.5) * 8, { ...box, x }] as const
      }),
    ]
    const costs = choices.map(([base, box]) => {
      const covered = samples
        .filter((_, i) => i !== own)
        .flat()
        .filter(
          ([x, y]) =>
            x > box.x - 5 &&
            x < box.x + box.width + 5 &&
            y > box.y - 5 &&
            y < box.y + box.height + 5,
        )
      return base + covered.length * 2 + sum(labels.map((other) => overlap(other, box))) * 2
    })
    const best = Math.min(...costs)
    crowded += best
    labels.push({ ...choices[costs.indexOf(best)]![1], lines: label.lines })
  })

  for (const [key, between] of straight) {
    const [c, i] = key.split(" ").map(Number) as [number, number]
    const [upper, lower] = [boxes.get(order[c]![i]!)!, boxes.get(order[c]![i + 1]!)!]
    const top = upper.y + upper.height
    const slotWidths = between.map((link) => BAND + (straightLabels.get(link)?.width ?? 16))
    const spare = (upper.width - sum(slotWidths)) / (between.length + 1)
    let x = upper.x + spare
    between.forEach((link, index) => {
      const label = straightLabels.get(link)
      const bandX = between.length === 1 ? upper.x + upper.width / 2 : x + BAND / 2
      const down = at(paths[link]![0]!).i === i
      const [y1, y2] = down ? [top, lower.y] : [lower.y, top]
      placed[link] = {
        link: links[link]!,
        path: `M${n(bandX)} ${n(y1)}L${n(bandX)} ${n(y2)}`,
        end: { x: bandX, y: y2, angle: down ? 90 : 270 },
      }
      if (label)
        labels.push({
          ...label,
          x: bandX + BAND / 2 + 2,
          y:
            top +
            (lower.y -
              top -
              sum((laneRows.get(key) ?? []).map(({ label: { height } }) => height + 6)) -
              label.height) /
              2,
        })
      x += slotWidths[index]! + spare
    })
  }
  for (const { link, c, side, lane, a, b } of laneHops) {
    const [x, y1] = pointOf(a)
    const y2 = b.y
    const out = side === "right" ? 1 : -1
    const laneX = x + out * (FIRST_LANE + (lane - 1) * LANE)
    const turn = Math.sign(y2 - y1) * Math.min(14, Math.abs(y2 - y1) / 2)
    placed[link] = {
      link: links[link]!,
      path: `M${n(x)} ${n(y1)}L${n(laneX - out * 14)} ${n(y1)}Q${n(laneX)} ${n(y1)} ${n(laneX)} ${n(y1 + turn)}L${n(laneX)} ${n(y2 - turn)}Q${n(laneX)} ${n(y2)} ${n(laneX - out * 14)} ${n(y2)}L${n(x)} ${n(y2)}`,
      end: { x, y: y2, angle: side === "right" ? 180 : 0 },
    }
    for (const [key, rows] of laneRows) {
      const row = rows.findIndex((one) => one.link === link)
      if (row === -1) continue
      const lower = boxes.get(order[c]![Number(key.split(" ")[1]) + 1]!)!
      const { label } = rows[row]!
      const y = lower.y - 8 - sum(rows.slice(row).map((one) => one.label.height + 6)) + 6
      labels.push({ ...label, x: side === "right" ? laneX + 7 - label.width : laneX - 7, y })
    }
  }

  const all = [...boxes.values(), ...labels]
  const shift = TOP - Math.min(...all.map(({ y }) => y))
  const height = Math.ceil(Math.max(...all.map((box) => box.y + box.height)) + shift + BOTTOM)
  const placedCards = [...boxes].flatMap(([key, box]) => {
    const slot = slots.get(key)!
    return slot.kind === "card"
      ? [{ ...box, y: box.y + shift, card: card.get(slot.id)!, content: contents.get(key)! }]
      : []
  })
  const wraps = sum(
    placedCards.map(
      ({ content: { texts } }) => texts.filter(({ role }) => role === "title").length - 1,
    ),
  )
  const slopes = sum(hops.map(({ a, b }) => Math.abs(a.y - b.y)))
  const passes = sum(paths.map((path) => path.length - 2))
  const score =
    height +
    0.25 * slopes +
    45 * passes +
    60 * lanes.length +
    15 * sum([...straight.values()].map((one) => one.length)) +
    25 * wraps +
    crowded
  return {
    width,
    height,
    score,
    cards: placedCards,
    links: placed.map((one) => ({
      ...one!,
      path: one!.path.replaceAll(
        /(-?[\d.]+) (-?[\d.]+)/g,
        (_, x: string, y: string) => `${x} ${n(Number(y) + shift)}`,
      ),
      end: { ...one!.end, y: one!.end.y + shift },
    })),
    labels: labels.map((label) => ({ ...label, y: label.y + shift })),
  }
}

type Ordering = ReturnType<typeof orderSlots>

// Finding the orders is most of the work and does not depend on the width, so a resize reuses them.
const known = new WeakMap<Diagram, Map<number, ReadonlyArray<Ordering>>>()

const orderingsOf = (diagram: Diagram, count: number): ReadonlyArray<Ordering> => {
  const byCount = known.get(diagram) ?? new Map<number, ReadonlyArray<Ordering>>()
  known.set(diagram, byCount)
  const found = byCount.get(count)
  if (found !== undefined) return found
  const heights = new Map(diagram.cards.map((card) => [card.id, layContent(card, 200).height]))
  const orderings = columnChoices(diagram, count, (id) => heights.get(id)!).map((columns) =>
    orderSlots(columns, diagram.links),
  )
  byCount.set(count, orderings)
  return orderings
}

const lastPlaced = new WeakMap<Diagram, Placement>()

export const placeDiagram = (diagram: Diagram, width: number): Placement => {
  const last = lastPlaced.get(diagram)
  if (last?.width === width) return last
  const choices = (count: number) =>
    orderingsOf(diagram, count).flatMap((ordering) => arrange(diagram, ordering, width) ?? [])
  const wide = width < MIN_COLUMNS_WIDTH ? [] : [2, 3, MAX_COLUMNS].flatMap(choices)
  const all = wide.length > 0 ? wide : choices(1)
  const placed = all.reduce((best, one) => (one.score < best.score ? one : best))
  lastPlaced.set(diagram, placed)
  return placed
}

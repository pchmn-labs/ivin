import type { Diagram, DiagramLink } from "@ivin/contracts/diagram"

export const MAX_COLUMNS = 4
// Placing one way takes about half a millisecond, and a chain of 12 cards has 165 ways to fill 4 columns.
const MAX_CHOICES = 10

// The cards of each rank, a card one rank after the last card that leads to it. Links that close a loop are left out.
const ranksOf = ({ cards, links }: Diagram): ReadonlyArray<ReadonlyArray<string>> => {
  const next = new Map(cards.map(({ id }) => [id, [] as string[]]))
  const linked = new Set<string>()
  const entered = new Set<string>()
  for (const { from, to } of links) {
    if (from === to) continue
    next.get(from)!.push(to)
    linked.add(from).add(to)
    entered.add(to)
  }
  const state = new Map<string, "open" | "done">()
  const order: string[] = []
  const forward: Array<readonly [string, string]> = []
  const visit = (id: string) => {
    state.set(id, "open")
    for (const to of next.get(id)!) {
      if (state.get(to) === "open") continue
      forward.push([id, to])
      if (state.get(to) === undefined) visit(to)
    }
    state.set(id, "done")
    order.unshift(id)
  }
  const starts = cards.map(({ id }) => id).filter((id) => linked.has(id))
  for (const id of [...starts.filter((one) => !entered.has(one)), ...starts])
    if (state.get(id) === undefined) visit(id)

  const rank = new Map(order.map((id) => [id, 0]))
  for (const id of order)
    for (const [from, to] of forward)
      if (from === id) rank.set(to, Math.max(rank.get(to)!, rank.get(id)! + 1))
  // A card that only leads to later ones sits just before them.
  for (const id of order.toReversed()) {
    const after = forward.filter(([from]) => from === id).map(([, to]) => rank.get(to)!)
    if (after.length > 0 && !forward.some(([, to]) => to === id))
      rank.set(id, Math.min(...after) - 1)
  }
  const ranks: string[][] = []
  for (const { id } of cards) {
    const at = rank.get(id)
    if (at !== undefined) (ranks[at] ??= []).push(id)
  }
  return ranks.filter((one) => one !== undefined)
}

const splits = <A>(
  items: ReadonlyArray<A>,
  count: number,
): ReadonlyArray<ReadonlyArray<ReadonlyArray<A>>> => {
  if (count === 1) return [[items]]
  return Array.from({ length: items.length - count + 1 }, (_, i) => i + 1).flatMap((size) =>
    splits(items.slice(size), count - 1).map((rest) => [items.slice(0, size), ...rest]),
  )
}

// Every way to put the cards in `count` columns that keeps their order from left to right.
export const columnChoices = (
  diagram: Diagram,
  count: number,
  heightOf: (id: string) => number,
): ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>> => {
  const ranks = ranksOf(diagram)
  const alone = diagram.cards.map(({ id }) => id).filter((id) => !ranks.some((r) => r.includes(id)))
  if (ranks.length + alone.length < count) return []
  const heights = (columns: ReadonlyArray<ReadonlyArray<string>>) =>
    columns.map((column) => column.reduce((sum, id) => sum + heightOf(id) + 34, 0))
  const choices = splits(ranks, Math.min(count, Math.max(ranks.length, 1))).map((split) => {
    const columns = Array.from({ length: count }, (_, i) => (split[i] ?? []).flat())
    for (const id of alone) {
      const all = heights(columns)
      columns[all.indexOf(Math.min(...all))]!.push(id)
    }
    return columns
  })
  return choices
    .map((columns) => ({ columns, tallest: Math.max(...heights(columns)) }))
    .toSorted((a, b) => a.tallest - b.tallest)
    .slice(0, MAX_CHOICES)
    .map(({ columns }) => columns)
}

// A card, or the place a link takes in a column it passes through.
export type Slot =
  | { readonly kind: "card"; readonly id: string }
  | { readonly kind: "pass"; readonly link: number }

export const slotKey = (slot: Slot) =>
  slot.kind === "card" ? `card ${slot.id}` : `pass ${slot.link}`

const columnOf = (columns: ReadonlyArray<ReadonlyArray<string>>, id: string) =>
  columns.findIndex((column) => column.includes(id))

const costOf = (
  order: ReadonlyArray<ReadonlyArray<string>>,
  hops: ReadonlyArray<readonly [string, string]>,
  given: ReadonlyMap<string, number>,
) => {
  const at = new Map(
    order.flatMap((column, c) =>
      column.map((key, i) => [key, { c, i, y: (i + 0.5) / column.length }]),
    ),
  )
  let cost = 0
  hops.forEach(([a, b], n) => {
    const [from, to] = [at.get(a)!, at.get(b)!]
    if (from.c === to.c) {
      cost += 3 * (Math.abs(from.i - to.i) - 1) + (from.i > to.i ? 3.5 - from.c * 0.1 : 0)
      return
    }
    cost += 0.6 * Math.abs(from.y - to.y)
    for (const [c, d] of hops.slice(n + 1)) {
      const [other, end] = [at.get(c)!, at.get(d)!]
      const [left, right] = from.c < to.c ? [from, to] : [to, from]
      const [otherLeft, otherRight] = other.c < end.c ? [other, end] : [end, other]
      if (left.c !== otherLeft.c || right.c !== otherRight.c) continue
      if ((left.i - otherLeft.i) * (right.i - otherRight.i) < 0) cost += 4
    }
  })
  for (const column of order)
    column.forEach((key, i) => {
      for (const later of column.slice(i + 1))
        if ((given.get(key) ?? 0) > (given.get(later) ?? Infinity)) cost += 0.05
    })
  return cost
}

// Orders each column so that few links cross, and says what each link passes through from one column to the next.
export const orderSlots = (
  columns: ReadonlyArray<ReadonlyArray<string>>,
  links: ReadonlyArray<DiagramLink>,
) => {
  const slots = new Map<string, Slot>()
  const add = (slot: Slot) => {
    slots.set(slotKey(slot), slot)
    return slotKey(slot)
  }
  let order = columns.map((column) => column.map((id) => add({ kind: "card", id })))
  const given = new Map(order.flat().map((key, i) => [key, i]))
  const paths = links.map(({ from, to }, link) => {
    const [a, b] = [columnOf(columns, from), columnOf(columns, to)]
    const step = Math.sign(b - a)
    const path = [`card ${from}`]
    for (let c = a + step; step !== 0 && c !== b; c += step) {
      const key = `${add({ kind: "pass", link })} ${c}`
      slots.set(key, { kind: "pass", link })
      order[c]!.push(key)
      path.push(key)
    }
    return [...path, `card ${to}`]
  })
  const hops = paths.flatMap((path) => path.slice(1).map((key, i) => [path[i]!, key] as const))
  let cost = costOf(order, hops, given)
  for (let better = true; better;) {
    better = false
    for (let c = 0; c < order.length; c += 1)
      for (let from = 0; from < order[c]!.length; from += 1)
        for (let to = 0; to < order[c]!.length; to += 1) {
          if (from === to) continue
          const column = [...order[c]!]
          column.splice(to, 0, ...column.splice(from, 1))
          const tried = order.with(c, column)
          const triedCost = costOf(tried, hops, given)
          if (triedCost < cost - 1e-6) {
            order = tried
            cost = triedCost
            better = true
          }
        }
  }
  return { order, slots, paths }
}

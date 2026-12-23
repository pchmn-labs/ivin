import { expect, test } from "vitest"
import { shifts } from "../../../core/components/drag-reorder/slots.ts"
import { groupLineShift } from "./group-line.ts"

const order = ["a", "name", "b", "c", "d"]
const spans = order.map((_, index) => ({ start: index * 10, size: 10 }))
const group = { id: "g", keys: ["b", "c"] }

test.each([
  ["a tab from the left, dropped after the name", "a", "name", "g", { start: -10, end: 0 }],
  ["a tab from the left, dropped after the group", "a", "d", null, { start: -10, end: -10 }],
  ["a tab from the right, dropped in the group", "d", "c", "g", { start: 0, end: 10 }],
  ["a tab from the right, dropped before the name", "d", "name", null, { start: 10, end: 10 }],
  ["a tab of the group, moved within it", "b", "c", "g", { start: 0, end: 0 }],
  ["a tab of the group, dropped past it", "b", "d", null, { start: 0, end: -10 }],
  ["a tab of the group, dropped before the name", "c", "name", null, { start: 10, end: 0 }],
] as const)("%s", (_, moved, target, landsIn, expected) => {
  const offsets = shifts(spans, order.indexOf(moved), order.indexOf(target))
  expect(groupLineShift({ order, spans, offsets, moved }, "name", group, landsIn)).toEqual(expected)
})

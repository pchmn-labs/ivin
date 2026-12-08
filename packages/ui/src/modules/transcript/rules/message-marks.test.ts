import { expect, test } from "vitest"
import { turnsHolding } from "./message-marks.ts"

const turn = (id: string, position: number) => ({ id, position, text: id, lastAgentMessage: null })

test("an item belongs to the turn of the last user message at or before it", () => {
  const marks = [turn("q1", 0), turn("q2", 10), turn("q3", 25)]
  expect([...turnsHolding(marks, [10, 24, 99, 3])].toSorted()).toEqual(["q1", "q2", "q3"])
  expect([...turnsHolding(marks, [11])]).toEqual(["q2"])
})

test("an item before the first user message holds no turn", () => {
  expect(turnsHolding([turn("q1", 5)], [2]).size).toBe(0)
})

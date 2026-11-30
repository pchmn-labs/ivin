import { expect, test } from "vitest"
import { hasOutput, makeOutputQueue, pushOutput, QUEUE_LIMIT, takeOutput } from "./output-queue.ts"

test("data is taken in order, a frame's worth at a time", () => {
  const queue = makeOutputQueue()
  pushOutput(queue, { _tag: "data", data: "abcd" })
  pushOutput(queue, { _tag: "data", data: "efgh" })
  expect(takeOutput(queue, 6)).toEqual({ reset: false, data: "abcdef" })
  expect(queue.size).toBe(2)
  expect(takeOutput(queue, 6)).toEqual({ reset: false, data: "gh" })
  expect(hasOutput(queue)).toBe(false)
})

test("a reset drops what was queued before it", () => {
  const queue = makeOutputQueue()
  pushOutput(queue, { _tag: "data", data: "old" })
  pushOutput(queue, { _tag: "reset", data: "screen" })
  pushOutput(queue, { _tag: "data", data: "!" })
  expect(takeOutput(queue, 100)).toEqual({ reset: true, data: "screen!" })
})

test("an empty reset still clears the screen", () => {
  const queue = makeOutputQueue()
  pushOutput(queue, { _tag: "reset", data: "" })
  expect(hasOutput(queue)).toBe(true)
  expect(takeOutput(queue, 100)).toEqual({ reset: true, data: "" })
})

test("past the bound, the queue asks to start again and holds nothing", () => {
  const queue = makeOutputQueue()
  expect(pushOutput(queue, { _tag: "data", data: "x".repeat(QUEUE_LIMIT) })).toBe(false)
  expect(pushOutput(queue, { _tag: "data", data: "y" })).toBe(true)
  expect(hasOutput(queue)).toBe(false)
  expect(queue.size).toBe(0)
})

test("a reset past the bound is kept, so the feed does not start again forever", () => {
  const queue = makeOutputQueue()
  expect(pushOutput(queue, { _tag: "reset", data: "x".repeat(QUEUE_LIMIT + 1) })).toBe(false)
  expect(hasOutput(queue)).toBe(true)
})

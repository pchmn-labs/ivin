import type { HarnessOutput } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { makeTurnOpening } from "./turn-opening.ts"

const read = (messageId: string): HarnessOutput => ({ type: "message_read", messageId })
const running: HarnessOutput = { type: "status", status: "running", raw: null }
const idle: HarnessOutput = { type: "status", status: "idle", raw: null }
const compacting: HarnessOutput = { type: "compaction_started", raw: null }

const after = (outputs: HarnessOutput[]) => {
  const turns = makeTurnOpening()
  for (const output of outputs) turns.observe(output)
  return turns
}

test("a Stop for a message's turn is dropped once the agent opened the next queued message's turn", () => {
  const turns = after([read("m1"), running, idle, read("m2"), running])

  expect(turns.stops({ openedBy: "m1" })).toBe(false)
  expect(turns.stops({ openedBy: "m2" })).toBe(true)
})

test("a Stop for a message the agent has not read yet goes through", () => {
  expect(after([read("m1"), running]).stops({ openedBy: "m2" })).toBe(true)
})

test("a steer read during a turn does not change the turn's opening", () => {
  expect(after([read("m1"), running, read("s1")]).stops({ openedBy: "m1" })).toBe(true)
})

test("a message read after its turn's running status still opens it", () => {
  expect(after([running, read("m1")]).stops({ openedBy: "m1" })).toBe(true)
})

test("a Stop for a turn the agent opened is dropped once a queued message opened the next turn", () => {
  const turns = after([read("m1"), running, idle, running, idle, read("m2"), running])

  expect(turns.stops({ after: "m1" })).toBe(false)
})

test("a Stop for a turn the agent opened, after its last message read, goes through while it runs", () => {
  expect(after([read("m1"), running, idle, running]).stops({ after: "m1" })).toBe(true)
  expect(after([read("m1"), running, idle, compacting]).stops({ after: "m1" })).toBe(true)
  expect(after([]).stops({ after: null })).toBe(true)
})

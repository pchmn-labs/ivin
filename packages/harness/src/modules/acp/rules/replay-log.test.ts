import { expect, test } from "vitest"
import { replayLog } from "./replay-log.ts"

test("a load that does not read the conversation back holds none of it", () => {
  const log = replayLog()
  log.open(false)
  log.record({ sessionUpdate: "agent_message_chunk" })
  expect(log.held()).toBe(0)
  expect(log.take()).toEqual([])
})

test("starting over reads the replayed conversation once, then holds none of it", () => {
  const log = replayLog()
  log.open(true)
  log.record({ sessionUpdate: "user_message_chunk" })
  log.record({ sessionUpdate: "agent_message_chunk" })
  expect(log.take()).toHaveLength(2)
  expect(log.held()).toBe(0)
})

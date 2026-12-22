import { expect, test } from "vitest"
import { readEventFilter } from "./event-filter.ts"

test("each event takes its own filter field only, and none given means every event", () => {
  expect(readEventFilter("annotation.changed", { kind: "pr" })).toEqual({ value: "pr" })
  expect(readEventFilter("annotation.removed", { type: null, kind: "pr" })).toEqual({ value: "pr" })
  expect(readEventFilter("transcript.event", { type: "tool_call" })).toEqual({ value: "tool_call" })
  expect(readEventFilter("annotation.changed", { type: null, kind: null })).toEqual({ value: null })
  for (const [name, filter] of [
    ["annotation.changed", { type: "pr" }],
    ["annotation.changed", { type: "pr", kind: "pr" }],
    ["annotation.changed", { kind: 1 }],
    ["transcript.event", { kind: "pr" }],
    ["session.created", { kind: "pr" }],
  ] as const)
    expect(readEventFilter(name, filter)).toHaveProperty("refusal")
})

import { expect, test } from "vitest"
import { agentCursorMsFrom } from "./web-page-settings.ts"

const cursorMs = (value: unknown) =>
  agentCursorMsFrom(JSON.stringify({ webPages: { agentCursorMs: value } }))

test("the agent's cursor takes the time set, 0 included, up to 5 s, and 500 ms when it is missing or invalid", () => {
  expect(cursorMs(0)).toBe(0)
  expect(cursorMs(250)).toBe(250)
  expect(cursorMs(60_000)).toBe(5_000)
  expect(cursorMs(-1)).toBe(500)
  expect(cursorMs("fast")).toBe(500)
  expect(agentCursorMsFrom(null)).toBe(500)
})

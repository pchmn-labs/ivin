import { expect, test } from "vitest"
import { runResultOf } from "./run-output.ts"

const line = (event: unknown) => JSON.stringify(event)

test("the answer is the text of the last step", () => {
  const stdout = [
    line({ type: "step_start" }),
    line({ type: "text", part: { text: "draft" } }),
    line({ type: "step_finish" }),
    line({ type: "step_start" }),
    line({ type: "text", part: { text: '{"title": ' } }),
    line({ type: "text", part: { text: '"Fix login"}' } }),
    line({ type: "step_finish" }),
  ].join("\n")

  expect(runResultOf(stdout)).toEqual({ ok: true, text: '{"title": "Fix login"}' })
})

test("an error event fails with OpenCode's message", () => {
  const stdout = [
    line({ type: "step_start" }),
    line({ type: "error", error: { type: "provider.quota", message: "No credits left" } }),
  ].join("\n")

  expect(runResultOf(stdout)).toEqual({ ok: false, message: "No credits left" })
})

test("output with no text fails", () => {
  expect(runResultOf("not json")).toMatchObject({ ok: false })
})

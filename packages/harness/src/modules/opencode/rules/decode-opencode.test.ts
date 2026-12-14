import type { HarnessOutput } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { decodeAcpLines } from "../../acp/rules/decode-acp.ts"
import failedTurn from "./fixtures/failed-turn.jsonl?raw"
import interruption from "./fixtures/interruption.jsonl?raw"
import permissionDeny from "./fixtures/permission-deny.jsonl?raw"
import thinking from "./fixtures/thinking.jsonl?raw"
import toolCall from "./fixtures/tool-call.jsonl?raw"

const stored = (outputs: HarnessOutput[]) =>
  outputs.filter((o) => o.type !== "delta" && o.type !== "context")
const types = (outputs: HarnessOutput[]) => stored(outputs).map((o) => o.type)

test("thinking streams as deltas and is stored as one block before the answer", () => {
  const outputs = decodeAcpLines(thinking)

  expect(outputs.some((o) => o.type === "delta" && o.kind === "thinking")).toBe(true)
  expect(outputs.some((o) => o.type === "delta" && o.kind === "assistant_text")).toBe(true)
  expect(types(outputs)).toEqual(["status", "thinking", "assistant_text", "usage", "status"])
  expect(stored(outputs).find((o) => o.type === "assistant_text")).toMatchObject({
    text: expect.stringMatching(/^No/),
  })
})

test("a turn's usage carries the cache tokens, the context size and the model", () => {
  const usage = stored(decodeAcpLines(thinking)).find((o) => o.type === "usage")

  expect(usage).toMatchObject({
    inputTokens: expect.any(Number),
    outputTokens: expect.any(Number),
    cacheReadTokens: expect.any(Number),
    contextSize: expect.any(Number),
    model: "claude-agent/sonnet",
    costUsd: null,
  })
})

test("a tool call is stored once its input is known, and its result shares its id", () => {
  const events = stored(decodeAcpLines(toolCall))
  const calls = events.filter((o) => o.type === "tool_call")
  const results = events.filter((o) => o.type === "tool_result")

  expect(calls).toMatchObject([
    { name: "read", input: { path: "note.txt" } },
    { name: "shell", input: { command: "echo hi" } },
  ])
  expect(results).toMatchObject([
    {
      toolCallId: calls[0]!.toolCallId,
      output: expect.stringContaining("hello world"),
      isError: false,
    },
    { toolCallId: calls[1]!.toolCallId, output: "hi\n", isError: false },
  ])
  expect(calls[1]!.raw).toMatchObject({ kind: "execute" })
})

test("an approval names the call it asks about, after the call and before its result", () => {
  const events = stored(decodeAcpLines(toolCall))

  expect(types(decodeAcpLines(toolCall))).toEqual([
    "status",
    "tool_call",
    "tool_result",
    "tool_call",
    "approval_request",
    "tool_result",
    "assistant_text",
    "usage",
    "status",
  ])
  expect(events.find((o) => o.type === "approval_request")).toMatchObject({
    requestId: "0",
    toolCallId: events.filter((o) => o.type === "tool_call")[1]!.toolCallId,
    name: "shell",
    input: { command: "echo hi" },
  })
})

test("a rejected call fails, and the turn OpenCode ends as cancelled is not an interruption", () => {
  const events = stored(decodeAcpLines(permissionDeny))

  expect(events.find((o) => o.type === "tool_result")).toMatchObject({ isError: true })
  expect(types(decodeAcpLines(permissionDeny))).not.toContain("interruption")
  expect(events.at(-1)).toMatchObject({ type: "status", status: "idle" })
})

test("a cancel ivin sent ends the turn with an interruption, then idle", () => {
  const outputs = types(decodeAcpLines(interruption))

  expect(outputs).toContain("interruption")
  expect(outputs.at(-1)).toBe("status")
  expect(outputs.indexOf("interruption")).toBeGreaterThan(outputs.indexOf("tool_result"))
})

test("a turn the agent fails becomes an error, then idle", () => {
  expect(stored(decodeAcpLines(failedTurn))).toMatchObject([
    { type: "status", status: "running" },
    { type: "error", message: expect.stringContaining("model is not supported") },
    { type: "status", status: "idle" },
  ])
})

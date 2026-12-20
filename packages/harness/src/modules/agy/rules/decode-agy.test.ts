import type { HarnessOutput } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { decodeAcpLines } from "../../acp/rules/decode-acp.ts"
import { acpToolActivity } from "../../acp/rules/tool-kind.ts"
import { AGY_TOOL_KINDS } from "./tool-kinds.ts"
import interruption from "./fixtures/interruption.jsonl?raw"
import permissionDeny from "./fixtures/permission-deny.jsonl?raw"
import toolCall from "./fixtures/tool-call.jsonl?raw"

const stored = (outputs: HarnessOutput[]) =>
  outputs.filter((o) => o.type !== "delta" && o.type !== "context")
const types = (outputs: HarnessOutput[]) => stored(outputs).map((o) => o.type)

test("a tool call is stored with its input, approved when asked, and paired with its result", () => {
  const events = stored(decodeAcpLines(toolCall))
  const calls = events.filter((o) => o.type === "tool_call")
  const results = events.filter((o) => o.type === "tool_result")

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
  expect(calls).toMatchObject([
    { name: "read_file", input: { Path: "/tmp/ivin-record/note.txt" } },
    { name: "run_command", input: { CommandLine: "echo hi" } },
  ])
  expect(results).toMatchObject([
    {
      toolCallId: calls[0]!.toolCallId,
      output: expect.stringContaining("hello world"),
      isError: false,
    },
    {
      toolCallId: calls[1]!.toolCallId,
      output: expect.stringContaining("hi"),
      isError: false,
    },
  ])
  expect(events.find((o) => o.type === "approval_request")).toMatchObject({
    requestId: "1",
    toolCallId: calls[1]!.toolCallId,
    name: "run_command",
    input: { CommandLine: "echo hi" },
  })
  expect(events.find((o) => o.type === "usage")).toMatchObject({
    inputTokens: 16098,
    outputTokens: 230,
    cacheReadTokens: 11399,
    contextSize: 1_048_576,
    model: "gemini-4-hydrogen",
    costUsd: null,
  })
})

test("a denied permission fails the call and ends the turn cleanly", () => {
  const events = stored(decodeAcpLines(permissionDeny))

  expect(events.find((o) => o.type === "tool_result")).toMatchObject({
    isError: true,
    output: expect.stringContaining("user denied permission"),
  })
  expect(types(decodeAcpLines(permissionDeny))).not.toContain("interruption")
  expect(events.at(-1)).toMatchObject({ type: "status", status: "idle" })
})

test("a cancel ivin sent ends the turn with an interruption, then idle", () => {
  const outputs = types(decodeAcpLines(interruption))

  expect(outputs).toContain("interruption")
  expect(outputs.at(-1)).toBe("status")
  expect(outputs.indexOf("interruption")).toBeGreaterThan(outputs.indexOf("tool_result"))
})

test("run_command calls report shell activity from CommandLine", () => {
  const activity = acpToolActivity((name) => AGY_TOOL_KINDS[name] ?? "other")

  expect(
    activity(
      { name: "run_command", input: { CommandLine: "git checkout -b feat/x" } },
      { output: "" },
    ),
  ).toEqual({
    type: "shell",
    command: "git checkout -b feat/x",
  })
})

import type { HarnessOutput } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { acpDecoder, decodeAcpLines, type AcpMessage } from "../../acp/rules/decode-acp.ts"
import compaction from "./fixtures/compaction.jsonl?raw"
import { openCodeTasks } from "./background-tasks.ts"
import backgroundShell from "./fixtures/background-shell.jsonl?raw"
import backgroundSubagent from "./fixtures/background-subagent.jsonl?raw"
import failedTurn from "./fixtures/failed-turn.jsonl?raw"
import interruption from "./fixtures/interruption.jsonl?raw"
import permissionDeny from "./fixtures/permission-deny.jsonl?raw"
import questionAnswer from "./fixtures/question-answer.jsonl?raw"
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

test("an agent whose thoughts head steps marks its thinking, streamed and stored, and only it", () => {
  const outputs = decodeAcpLines(thinking, null, true)
  const thoughts = outputs.filter(
    (o) => o.type === "thinking" || (o.type === "delta" && o.kind === "thinking"),
  )

  expect(thoughts.length).toBeGreaterThan(1)
  expect(thoughts.every((o) => "headsStep" in o && o.headsStep)).toBe(true)
  expect(outputs.filter((o) => "headsStep" in o)).toHaveLength(thoughts.length)
  expect(decodeAcpLines(thinking).some((o) => "headsStep" in o)).toBe(false)
})

test("a turn's usage carries the cache tokens, the context window and the model", () => {
  const usage = stored(decodeAcpLines(thinking)).find((o) => o.type === "usage")

  expect(usage).toMatchObject({
    inputTokens: expect.any(Number),
    outputTokens: expect.any(Number),
    cacheReadTokens: expect.any(Number),
    contextSize: 1_000_000,
    model: "claude-agent/sonnet",
    costUsd: null,
  })
})

test("usage_update carries the session cost in USD when OpenCode reports one", () => {
  const context = decodeAcpLines(backgroundSubagent).find((o) => o.type === "context")

  expect(context).toMatchObject({
    type: "context",
    tokens: 10466,
    costUsd: 0.00072414,
    costSessionId: "ses_d808179e3ffegMXtH6Nughk7iI",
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

const statuses = (outputs: HarnessOutput[]) =>
  outputs.flatMap((o) => (o.type === "status" ? [o.status] : []))

test("a background subagent is a task from its call to its end, its work under that call", () => {
  const outputs = stored(decodeAcpLines(backgroundSubagent, openCodeTasks))
  const call = outputs.find((o) => o.type === "tool_call" && o.name === "subagent")!
  const toolCallId = call.type === "tool_call" ? call.toolCallId : ""

  expect(outputs.find((o) => o.type === "task_started")).toMatchObject({
    taskId: "ses_d80817281ffeCuXYlxSq665OYk",
    toolCallId,
    kind: "agent",
    description: "Read note.txt first word",
    prompt: expect.stringContaining("note.txt"),
  })
  expect(
    outputs.filter((o) => "parentToolCallId" in o && o.parentToolCallId === toolCallId),
  ).toMatchObject([
    { type: "tool_call", name: "read" },
    { type: "tool_result", output: expect.stringContaining("hello world") },
    { type: "assistant_text", text: "hello" },
  ])
  expect(outputs.find((o) => o.type === "task_ended")).toMatchObject({
    taskId: "ses_d80817281ffeCuXYlxSq665OYk",
    outcome: "completed",
    summary: "hello",
  })
})

test("the turn the agent starts to report a task runs from its first update to the quiet after it", () => {
  const outputs = stored(decodeAcpLines(backgroundSubagent, openCodeTasks))
  const ended = outputs.findIndex((o) => o.type === "task_ended")

  expect(statuses(outputs)).toEqual(["running", "idle", "running", "idle"])
  expect(outputs.slice(ended + 1).map((o) => o.type)).toEqual([
    "status",
    "assistant_text",
    "status",
  ])
})

test("a command moved to the background is a task, with its output file and its process", () => {
  const decoder = acpDecoder("", openCodeTasks)
  const outputs = backgroundShell
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      const { from, message } = JSON.parse(line) as {
        from: "client" | "agent"
        message: AcpMessage
      }
      return decoder[from](message)
    })

  expect(outputs.find((o) => o.type === "task_started")).toMatchObject({
    taskId: "sh_27f7d79e6001r0vGfssH6xSofO",
    kind: "command",
    description: "sleep 15; echo done",
  })
  expect(outputs.find((o) => o.type === "task_output_file")).toMatchObject({
    taskId: "sh_27f7d79e6001r0vGfssH6xSofO",
    path: expect.stringMatching(/sh_27f7d79e6001r0vGfssH6xSofO\.out$/),
  })
  expect(decoder.runningCommands()).toEqual([
    { taskId: "sh_27f7d79e6001r0vGfssH6xSofO", pid: 63819 },
  ])
  expect(decoder.commandEnded("sh_27f7d79e6001r0vGfssH6xSofO", "completed")).toMatchObject([
    { type: "task_ended", outcome: "completed" },
  ])
  expect(decoder.runningCommands()).toEqual([])
})

test("the turn the agent starts once a background command ends shows its report", () => {
  const outputs = stored(decodeAcpLines(backgroundShell, openCodeTasks))

  expect(statuses(outputs)).toEqual(["running", "idle", "running", "idle"])
  expect(outputs.at(-2)).toMatchObject({ type: "assistant_text", text: "done" })
})

test("a question call is a Question tied to the call, headed by each question's header", () => {
  const events = stored(decodeAcpLines(questionAnswer, openCodeTasks))
  const call = events.find((o) => o.type === "tool_call")

  expect(call).toMatchObject({ name: "question" })
  expect(events.find((o) => o.type === "question_request")).toMatchObject({
    toolCallId: call!.toolCallId,
    questions: [
      {
        question: "Which colour do you prefer? (You may pick several.)",
        header: "Colour",
        options: [
          { label: "Red", description: "" },
          { label: "Green", description: "" },
          { label: "Blue", description: "" },
        ],
        multiSelect: true,
      },
      { question: "Which fruit do you prefer?", header: "Fruit", multiSelect: false },
    ],
  })
})

test("a /compact turn reports the compaction OpenCode announces, with the size before it", () => {
  const outputs = stored(decodeAcpLines(compaction))
  expect(types(decodeAcpLines(compaction)).slice(-4)).toEqual([
    "status",
    "compaction_started",
    "compaction_ended",
    "status",
  ])
  expect(outputs.find((o) => o.type === "compaction_ended")).toMatchObject({
    outcome: "completed",
    auto: false,
    beforeTokens: 19_583,
    afterTokens: null,
  })
})

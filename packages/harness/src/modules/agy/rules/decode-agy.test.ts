import type { HarnessOutput } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { acpDecoder, decodeAcpLines } from "../../acp/rules/decode-acp.ts"
import { acpToolActivity } from "../../acp/rules/tool-kind.ts"
import { AGY_TOOL_KINDS } from "./tool-kinds.ts"
import interruption from "./fixtures/interruption.jsonl?raw"
import permissionDeny from "./fixtures/permission-deny.jsonl?raw"
import questionAnswer from "./fixtures/question-answer.jsonl?raw"
import toolCall from "./fixtures/tool-call.jsonl?raw"
import subagent from "./fixtures/subagent.jsonl?raw"
import backgroundCommand from "./fixtures/background-command.jsonl?raw"
import compaction from "./fixtures/compaction.jsonl?raw"
import { agyTasks } from "./subagent-transcript.ts"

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

test("an ask_question call is a Question tied to the call, with its options and multi-select", () => {
  const events = stored(decodeAcpLines(questionAnswer))
  const call = events.find((o) => o.type === "tool_call")

  expect(call).toMatchObject({ name: "ask_question" })
  expect(events.find((o) => o.type === "question_request")).toEqual({
    type: "question_request",
    requestId: "1",
    toolCallId: call!.toolCallId,
    questions: [
      {
        question: "Which colour do you prefer?",
        header: "Question 1",
        options: [
          { label: "Red", description: "" },
          { label: "Green", description: "" },
          { label: "Blue", description: "" },
        ],
        multiSelect: true,
      },
      {
        question: "Which fruit do you prefer?",
        header: "Question 2",
        options: [
          { label: "Apple", description: "" },
          { label: "Pear", description: "" },
        ],
        multiSelect: false,
      },
    ],
    raw: expect.anything(),
  })
  expect(events.filter((o) => o.type === "assistant_text").at(-1)).toMatchObject({
    text: "You picked Red and Apple.",
  })
})

test("a subagent's call the agent also reports in its session shows only its approval there", () => {
  const outputs = stored(decodeAcpLines(subagent, agyTasks))

  expect(
    outputs.filter((o) => o.type === "tool_call").map((o) => o.type === "tool_call" && o.name),
  ).toEqual(["invoke_subagent"])
  expect(outputs.find((o) => o.type === "approval_request")).toMatchObject({
    toolCallId: expect.stringMatching(/^[0-9a-f-]{36}:call_/),
    name: "run_command",
    input: { CommandLine: expect.stringContaining("ls -la") },
  })
  expect(types(decodeAcpLines(subagent, agyTasks)).filter((t) => t === "status")).toEqual([
    "status",
    "status",
  ])
})

test("a subagent's call waiting for its approval keeps the agent's own turn open until it ends", () => {
  const decoder = acpDecoder("", agyTasks)
  const call = "8b61d36e-299f-4d26-81d3-372dbdfe363d:call_1"
  const update = (status: string) => ({
    method: "session/update",
    params: { sessionId: "s", update: { sessionUpdate: "tool_call", toolCallId: call, status } },
  })
  decoder.agent(update("pending"))
  decoder.agent({
    id: 1,
    method: "session/request_permission",
    params: { sessionId: "s", toolCall: { toolCallId: call, name: "run_command" }, options: [] },
  })

  expect(decoder.ownTurn()).toBe(true)
  expect(decoder.endOwnTurn()).toEqual([])
  decoder.agent(update("completed"))
  expect(decoder.endOwnTurn()).toMatchObject([{ type: "status", status: "idle" }])
})

test("a daemon call left running after its turn ends with its task's start, and the task ends with Antigravity's message", () => {
  const decoder = acpDecoder("", agyTasks)
  const turn = backgroundCommand
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      const { from, message } = JSON.parse(line) as { from: "client" | "agent"; message: object }
      return decoder[from](message)
    })
  const call = turn.find((o) => o.type === "tool_call")
  expect(call).toMatchObject({ name: "run_command", input: { CommandLine: "sleep 30" } })
  expect(types(turn)).not.toContain("tool_result")
  expect(types(turn).at(-1)).toBe("status")

  const taskId = "94f163b8-a8d5-4ac5-8bd8-2fec511a4fa8/task-2"
  const started = decoder.notice({
    type: "command_started",
    taskId,
    command: "sleep 30",
    output: "Tool is running as a background task",
    outputFile: "/tmp/task-2.log",
  })
  expect(types(started)).toEqual(["tool_result", "task_started", "task_output_file"])
  expect(started[1]).toMatchObject({
    taskId,
    toolCallId: call!.type === "tool_call" && call!.toolCallId,
    kind: "command",
  })
  // Antigravity may still end the call itself once the command is done.
  expect(
    decoder.agent({
      method: "session/update",
      params: {
        sessionId: "s",
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: call!.type === "tool_call" ? call!.toolCallId : "",
          status: "completed",
        },
      },
    }),
  ).toEqual([])

  const ended = decoder.notice({
    type: "ended",
    session: taskId,
    parent: taskId,
    outcome: "failed",
    error: null,
    summary: "Command exited with code 1.",
    output: "boom",
  })
  expect(ended).toEqual([
    {
      type: "task_ended",
      taskId,
      outcome: "failed",
      summary: "Command exited with code 1.",
      output: "boom",
      raw: expect.anything(),
    },
  ])
  expect(
    decoder.notice({
      type: "ended",
      session: taskId,
      parent: taskId,
      outcome: "completed",
      error: null,
    }),
  ).toEqual([])
})

test("a background command whose command line two open calls share ends the newer call", () => {
  const decoder = acpDecoder("", agyTasks)
  const call = (toolCallId: string) =>
    decoder.agent({
      method: "session/update",
      params: {
        sessionId: "s",
        update: {
          sessionUpdate: "tool_call",
          toolCallId,
          status: "in_progress",
          rawInput: { CommandLine: "pnpm dev" },
        },
      },
    })
  call("old")
  call("new")
  const started = decoder.notice({
    type: "command_started",
    taskId: "t",
    command: "pnpm dev",
    output: "",
    outputFile: null,
  })
  expect(started.find((o) => o.type === "tool_result")).toMatchObject({ toolCallId: "new" })
})

test("a background command no open call runs starts no task", () => {
  const decoder = acpDecoder("", agyTasks)
  expect(
    decoder.notice({
      type: "command_started",
      taskId: "t",
      command: "sleep 30",
      output: "",
      outputFile: null,
    }),
  ).toEqual([])
})

test("a /compact turn is a compaction that ends with the turn, without the size the turn reports", () => {
  const outputs = decodeAcpLines(compaction)
  const compactTurn = outputs.slice(outputs.findIndex((o) => o.type === "compaction_started"))
  expect(compactTurn.map((o) => o.type)).toEqual([
    "compaction_started",
    "usage",
    "compaction_ended",
    "status",
  ])
  expect(compactTurn.find((o) => o.type === "compaction_ended")).toMatchObject({
    outcome: "completed",
    auto: false,
    beforeTokens: 3127 + 11_459,
    afterTokens: null,
  })
})

test("a compaction Antigravity made on its own ends at once, and one left by /compact waits for its turn", () => {
  const decoder = acpDecoder()
  expect(decoder.notice({ type: "compacted", beforeTokens: 500 })).toMatchObject([
    { type: "compaction_ended", outcome: "completed", auto: true, beforeTokens: 500 },
  ])
  decoder.client({
    id: 1,
    method: "session/prompt",
    params: { sessionId: "s", prompt: [{ type: "text", text: "/compact" }] },
  })
  expect(decoder.notice({ type: "compacted", beforeTokens: 500 })).toEqual([])
})

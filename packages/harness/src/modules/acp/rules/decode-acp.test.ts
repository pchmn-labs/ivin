import { expect, test } from "vitest"
import { acpDecoder, decodeAcpLines } from "./decode-acp.ts"

const line = (from: "client" | "agent", message: object) =>
  JSON.stringify({ from, message: { jsonrpc: "2.0", ...message } })
const update = (update: object) =>
  line("agent", { method: "session/update", params: { sessionId: "s", update } })

test("a call's result keeps the output an earlier update carried when a later one only completes it", () => {
  const outputs = decodeAcpLines(
    [
      line("client", { id: 1, method: "session/prompt", params: { sessionId: "s", prompt: [] } }),
      update({
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        title: "ls",
        kind: "execute",
        status: "pending",
      }),
      update({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "in_progress",
        rawInput: { command: "ls" },
        content: [{ type: "content", content: { type: "text", text: "a.txt\n" } }],
      }),
      update({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" }),
      line("agent", { id: 1, result: { stopReason: "end_turn" } }),
    ].join("\n"),
  )

  expect(outputs.find((o) => o.type === "tool_result")).toMatchObject({
    toolCallId: "t1",
    output: "a.txt\n",
    isError: false,
  })
})

test("an ended call's input and output are dropped, and a late update for it adds nothing", () => {
  const decoder = acpDecoder()
  const agent = (params: object) => decoder.agent({ method: "session/update", params })
  decoder.client({ id: 1, method: "session/prompt", params: { sessionId: "s", prompt: [] } })
  for (const id of ["t1", "t2", "t3"]) {
    agent({
      update: {
        sessionUpdate: "tool_call",
        toolCallId: id,
        title: "cat",
        status: "in_progress",
        rawInput: { path: id },
      },
    })
    agent({
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: id,
        status: "completed",
        content: [{ type: "content", content: { type: "text", text: "x".repeat(10_000) } }],
      },
    })
  }
  expect(decoder.heldCalls()).toBe(0)

  const late = agent({
    update: {
      sessionUpdate: "tool_call_update",
      toolCallId: "t2",
      status: "completed",
      rawOutput: { output: "again" },
    },
  })
  expect(late).toEqual([])
  expect(decoder.heldCalls()).toBe(0)
})

test("usage_update carries cumulative USD cost on context and ignores other currencies or absent cost", () => {
  const outputs = decodeAcpLines(
    [
      update({
        sessionUpdate: "usage_update",
        used: 1200,
        size: 200_000,
        cost: { amount: 0.0125, currency: "USD" },
      }),
      update({
        sessionUpdate: "usage_update",
        used: 2400,
        size: 200_000,
        cost: { amount: 0.05, currency: "EUR" },
      }),
      update({
        sessionUpdate: "usage_update",
        used: 3600,
        size: 200_000,
      }),
    ].join("\n"),
  )

  expect(outputs).toMatchObject([
    { type: "context", tokens: 1200, costUsd: 0.0125, costSessionId: "s" },
    { type: "context", tokens: 2400 },
    { type: "context", tokens: 3600 },
  ])
  expect("costUsd" in outputs[1]!).toBe(false)
  expect("costUsd" in outputs[2]!).toBe(false)
})

test("an ended subagent's late updates add nothing, and its summary still ends the task", () => {
  const decoder = acpDecoder("", { clientMeta: {}, started: () => null, notice: () => null })
  decoder.agent({
    method: "session/update",
    params: {
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        title: "agent",
        status: "in_progress",
      },
    },
  })
  decoder.notice({ type: "started", session: "sub", toolCallId: "t1", description: "Helper" })
  decoder.notice({
    type: "update",
    session: "sub",
    parent: "sub",
    update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "found it" } },
  })
  const ended = decoder.notice({
    type: "ended",
    session: "sub",
    parent: "sub",
    outcome: "completed",
    error: null,
  })
  expect(ended.at(-1)).toMatchObject({ type: "task_ended", taskId: "sub", summary: "found it" })

  const late = decoder.notice({
    type: "update",
    session: "sub",
    parent: "sub",
    update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "more" } },
  })
  expect(late).toEqual([])
})

import type { HarnessOutput } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { acpDecoder, type AcpMessage, type AcpSide } from "../../acp/rules/decode-acp.ts"
import subagentAuto from "./fixtures/subagent-auto.jsonl?raw"
import transcript from "./fixtures/subagent-transcript.jsonl?raw"
import { agyTasks, NEW_RUN, readSteps } from "./subagent-transcript.ts"

const SUBAGENT = "303dbcec-495d-40f0-9105-f901eeba5037"
const START = "call_7371629773371819880"
const lines = (text: string) => text.split("\n").filter((line) => line.trim() !== "")

const stored = (outputs: HarnessOutput[]) =>
  outputs.filter((o) => o.type !== "delta" && o.type !== "context")

test("a subagent's transcript becomes its calls with their results, and its last response ends it", () => {
  const { run, notices } = readSteps(SUBAGENT, NEW_RUN, lines(transcript))
  const updates = notices.flatMap((n) => (n.type === "update" ? [n.update] : []))

  expect(
    updates.filter((u) => (u as { sessionUpdate: string }).sessionUpdate === "tool_call"),
  ).toMatchObject([
    { name: "run_command", rawInput: { CommandLine: "cat note.txt", WaitMsBeforeAsync: 5000 } },
    { name: "run_command", rawInput: { CommandLine: "wc -c note.txt" } },
    { name: "send_message" },
  ])
  expect(
    updates.find((u) => (u as { sessionUpdate: string }).sessionUpdate === "tool_call_update"),
  ).toMatchObject({
    status: "completed",
    content: [{ content: { text: expect.stringMatching(/^Command exited with code 0/) } }],
  })
  expect(notices.at(-1)).toMatchObject({
    type: "ended",
    outcome: "completed",
    summary: expect.stringContaining("Both commands"),
  })
  expect(run.ended).toBe(true)
})

test("lines read in two parts give the notices one read gives", () => {
  const all = lines(transcript)
  const first = readSteps(SUBAGENT, NEW_RUN, all.slice(0, 2))
  const second = readSteps(SUBAGENT, first.run, all.slice(2))

  expect([...first.notices, ...second.notices]).toEqual(readSteps(SUBAGENT, NEW_RUN, all).notices)
})

test("a model call that failed neither answers nor ends the run, and a cancelled call failed", () => {
  const steps = [
    {
      step_index: 1,
      type: "PLANNER_RESPONSE",
      status: "DONE",
      tool_calls: [{ name: "run_command", args: {} }],
    },
    { step_index: 2, type: "GENERIC", status: "CANCELED", content: "Cancelled" },
    {
      step_index: 3,
      type: "PLANNER_RESPONSE",
      status: "ERROR",
      error: "stream reading error: unexpected EOF",
    },
    { step_index: 4, type: "ERROR_MESSAGE", status: "DONE", content: "unexpected EOF" },
  ].map((step) => JSON.stringify(step))
  const { run, notices } = readSteps(SUBAGENT, NEW_RUN, steps)

  expect(run.ended).toBe(false)
  expect(notices.at(-1)).toMatchObject({ type: "update", update: { status: "failed" } })
})

test("a subagent is a task from its call to its end, its steps under that call", () => {
  const decoder = acpDecoder("", agyTasks)
  const outputs = lines(subagentAuto).flatMap((line) => {
    const { from, message } = JSON.parse(line) as { from: AcpSide; message: AcpMessage }
    return decoder[from](message)
  })
  outputs.push(
    ...decoder.notice({
      type: "started",
      session: SUBAGENT,
      toolCallId: START,
      description: "Reader",
    }),
    ...readSteps(SUBAGENT, NEW_RUN, lines(transcript)).notices.flatMap(decoder.notice),
  )
  const events = stored(outputs)

  expect(events.find((o) => o.type === "task_started")).toMatchObject({
    taskId: SUBAGENT,
    toolCallId: START,
    kind: "agent",
    description: "Reader",
  })
  const steps = events.filter((o) => "parentToolCallId" in o && o.parentToolCallId === START)
  expect(steps.map((o) => o.type)).toEqual([
    "thinking",
    "tool_call",
    "tool_result",
    "tool_call",
    "tool_result",
    "tool_call",
    "tool_result",
    "assistant_text",
  ])
  expect(steps[2]).toMatchObject({ output: expect.stringContaining("hello world") })
  expect(events.at(-1)).toMatchObject({
    type: "task_ended",
    taskId: SUBAGENT,
    outcome: "completed",
    summary: expect.stringContaining("Both commands"),
  })
})

test("a call of an earlier run starts no task", () => {
  const decoder = acpDecoder("", agyTasks)
  expect(
    decoder.notice({
      type: "started",
      session: SUBAGENT,
      toolCallId: START,
      description: "Sleeper",
    }),
  ).toEqual([])
})

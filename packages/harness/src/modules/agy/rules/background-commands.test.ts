import { expect, test } from "vitest"
import { callsMadeAt, commandEndOf, commandStartOf } from "./background-commands.ts"
import ends from "./fixtures/background-command-ends.jsonl?raw"
import step from "./fixtures/background-command-step.jsonl?raw"

const [canceled, finished, failed] = ends
  .split("\n")
  .filter((line) => line !== "")
  .map((line) => JSON.parse(line) as unknown)

test("a running step that moved a command to the background names its task, command, log and call time", () => {
  expect(commandStartOf(step.trim())).toEqual({
    taskId: "94f163b8-a8d5-4ac5-8bd8-2fec511a4fa8/task-2",
    command: "sleep 30",
    output: expect.stringMatching(/^Tool is running as a background task with task id: /),
    outputFile:
      "/home/user/.gemini/antigravity-cli/brain/94f163b8-a8d5-4ac5-8bd8-2fec511a4fa8/.system_generated/tasks/task-2.log",
    movedAt: Date.parse("2026-12-21T14:53:21+01:00"),
  })
})

test("a model response that calls tools gives when its calls began", () => {
  const response = {
    type: "PLANNER_RESPONSE",
    created_at: "2026-12-21T13:53:18Z",
    tool_calls: [{ name: "run_command" }],
  }
  expect(callsMadeAt(JSON.stringify(response))).toBe(Date.parse("2026-12-21T13:53:18Z"))
  expect(callsMadeAt(JSON.stringify({ ...response, tool_calls: undefined }))).toBeNull()
  expect(callsMadeAt(step.trim())).toBeNull()
})

test("a step that is not a background command starts nothing", () => {
  const done = { type: "GENERIC", status: "DONE", content: "Command exited with code 0." }
  expect(commandStartOf(JSON.stringify(done))).toBeNull()
  expect(commandStartOf("{")).toBeNull()
})

test("a cancelled command ends stopped, a non-zero exit failed, and a zero exit completed with its output", () => {
  expect(commandEndOf(canceled)).toEqual({
    taskId: "94f163b8-a8d5-4ac5-8bd8-2fec511a4fa8/task-2",
    outcome: "stopped",
    summary: "Tool execution was canceled",
    output: null,
  })
  expect(commandEndOf(failed)).toEqual({
    taskId: "432dacf0-33fb-46e1-b01c-f1b4d48a3e88/task-223",
    outcome: "failed",
    summary: "Duration: 12s\nCommand exited with code 7.",
    output: "started web pid=60837\r\nstarted worker pid=60838\r\n",
  })
  expect(commandEndOf(finished)).toMatchObject({
    outcome: "completed",
    summary: "Duration: 12s\nCommand exited with code 0.",
    output: expect.stringContaining("https://github.com/pchmn-labs/ivin/pull/885"),
  })
})

test("a message another sender wrote about the task ends nothing", () => {
  expect(commandEndOf({ ...(canceled as object), sender: "someone-else" })).toBeNull()
})

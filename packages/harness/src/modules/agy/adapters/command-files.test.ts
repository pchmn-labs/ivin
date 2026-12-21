import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test, vi } from "vitest"
import type { TaskNotice } from "../../acp/rules/task-extension.ts"
import ends from "../rules/fixtures/background-command-ends.jsonl?raw"
import step from "../rules/fixtures/background-command-step.jsonl?raw"
import { listProcesses, type ProcessEntry, watchTranscript } from "./command-files.ts"

const SESSION = "94f163b8-a8d5-4ac5-8bd8-2fec511a4fa8"
const TASK = `${SESSION}/task-2`
const AGENT_PID = 500
const RESPONSE_AT = Date.parse("2026-12-21T13:53:18Z")
const response = (at: number) =>
  `${JSON.stringify({ type: "PLANNER_RESPONSE", status: "DONE", created_at: new Date(at).toISOString(), tool_calls: [{ name: "run_command" }] })}\n`
const stepOf = (task: string, command: string) =>
  step
    .replaceAll(TASK, `${SESSION}/${task}`)
    .replace("Task Description: sleep 30", `Task Description: ${command}`)
const canceled = ends.split("\n")[0]!
const stops: Array<() => void> = []
const folders: string[] = []

afterEach(async () => {
  for (const stop of stops.splice(0)) stop()
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true })
})

const brainWith = async (earlier: string) => {
  const brain = await mkdtemp(join(tmpdir(), "ivin-agy-commands-"))
  folders.push(brain)
  const own = join(brain, SESSION, ".system_generated")
  await mkdir(join(own, "logs"), { recursive: true })
  await mkdir(join(own, "messages"), { recursive: true })
  await writeFile(join(own, "logs", "transcript_full.jsonl"), earlier)
  return {
    brain,
    own,
    append: (text: string) => appendFile(join(own, "logs", "transcript_full.jsonl"), text),
  }
}

const watch = (
  brain: string,
  processes: () => Promise<readonly ProcessEntry[]>,
  takes: (notice: TaskNotice) => boolean = () => true,
) => {
  const notices: TaskNotice[] = []
  const watcher = watchTranscript(
    SESSION,
    (notice) => {
      const took = takes(notice)
      if (took) notices.push(notice)
      return took
    },
    AGENT_PID,
    { brain, pollMs: 10, processes },
  )
  stops.push(watcher.stop)
  return { notices, groupsOf: watcher.groupsOf }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 40))

const child = (
  pid: number,
  startedAt: number,
  extra: Partial<ProcessEntry> = {},
): ProcessEntry => ({
  pid,
  ppid: AGENT_PID,
  pgid: pid,
  startedAt,
  ...extra,
})

test("a command moved to the background starts a task, which ends with Antigravity's message", async () => {
  const { brain, own, append } = await brainWith("")
  const { notices } = watch(brain, async () => [])
  await settle()
  await append(response(RESPONSE_AT) + step)

  await vi.waitFor(() =>
    expect(notices).toEqual([
      {
        type: "command_started",
        taskId: TASK,
        command: "sleep 30",
        output: expect.stringMatching(/^Tool is running as a background task/),
        outputFile: expect.stringMatching(/task-2\.log$/),
      },
    ]),
  )
  await writeFile(join(own, "messages", "end.json"), canceled)
  await vi.waitFor(() =>
    expect(notices[1]).toEqual({
      type: "ended",
      session: TASK,
      parent: TASK,
      outcome: "stopped",
      error: null,
      summary: "Tool execution was canceled",
    }),
  )
})

test("a task's process groups are Antigravity's children that started since its call and before the next task's call", async () => {
  const { brain, append } = await brainWith("")
  const second = RESPONSE_AT + 20_000
  const processes = [
    child(601, RESPONSE_AT + 2_000),
    // A command of the same line that started after the task did.
    child(602, RESPONSE_AT + 15_000),
    child(603, RESPONSE_AT - 5_000),
    child(604, RESPONSE_AT + 2_000, { pgid: 601 }),
    child(605, RESPONSE_AT + 2_000, { ppid: 1 }),
    child(606, second + 1_000),
  ]
  const { notices, groupsOf } = watch(brain, async () => processes)
  await settle()
  await append(
    response(RESPONSE_AT) +
      stepOf("task-2", "pnpm dev") +
      response(second) +
      stepOf("task-5", "pnpm api"),
  )
  await vi.waitFor(() => expect(notices).toHaveLength(2))

  expect(await groupsOf(TASK)).toEqual([601, 602])
  expect(await groupsOf(`${SESSION}/task-5`)).toEqual([606])
  expect(await groupsOf("unknown")).toBeNull()
})

test("a step whose call has not reached the run yet is offered again, and its end read once it starts", async () => {
  const { brain, own, append } = await brainWith("")
  let known = false
  const { notices } = watch(
    brain,
    async () => [],
    (notice) => known || notice.type !== "command_started",
  )
  await settle()
  await append(response(RESPONSE_AT) + step)
  await writeFile(join(own, "messages", "end.json"), canceled)
  await settle()
  known = true

  await vi.waitFor(() =>
    expect(notices.map((notice) => notice.type)).toEqual(["command_started", "ended"]),
  )
})

test("the calls of one response begin one after another, and a child within a second of a call belongs to no task for sure", async () => {
  const { brain, append } = await brainWith("")
  // The fixture's step went to the background three seconds after the response.
  const moved = RESPONSE_AT + 3_000
  const processes = [child(601, RESPONSE_AT + 1_000), child(602, moved + 7_000)]
  const { notices, groupsOf } = watch(brain, async () => processes)
  await settle()
  await append(response(RESPONSE_AT) + stepOf("task-2", "pnpm dev") + stepOf("task-3", "pnpm api"))
  await vi.waitFor(() => expect(notices).toHaveLength(2))

  expect(await groupsOf(TASK)).toEqual([601])
  expect(await groupsOf(`${SESSION}/task-3`)).toEqual([602])
  processes.push(child(603, moved + 500))
  expect(await groupsOf(TASK)).toBeNull()
  expect(await groupsOf(`${SESSION}/task-3`)).toBeNull()
})

test("an end read before its start is read again until the task starts", async () => {
  const { brain, own, append } = await brainWith("")
  const { notices } = watch(brain, async () => [])
  await settle()
  await append(response(RESPONSE_AT) + stepOf("task-9", "pnpm api"))
  await vi.waitFor(() => expect(notices).toHaveLength(1))
  await writeFile(join(own, "messages", "end.json"), canceled)
  await settle()
  await append(step)

  await vi.waitFor(() =>
    expect(notices.map((notice) => notice.type)).toEqual([
      "command_started",
      "command_started",
      "ended",
    ]),
  )
})

test("a process list that fails leaves the groups unknown", async () => {
  const { brain, append } = await brainWith("")
  const { notices, groupsOf } = watch(brain, () => Promise.reject(new Error("ps failed")))
  await settle()
  await append(response(RESPONSE_AT) + step)
  await vi.waitFor(() => expect(notices).toHaveLength(1))

  expect(await groupsOf(TASK)).toBeNull()
})

test("the steps and messages already written belong to earlier runs and start or end nothing", async () => {
  const { brain, own } = await brainWith(response(RESPONSE_AT) + step)
  await writeFile(join(own, "messages", "end.json"), canceled)
  const { notices } = watch(brain, async () => [])
  await settle()

  expect(notices).toEqual([])
})

test("a checkpoint written after the model answered is a compaction, read from the same transcript tail", async () => {
  const { brain, append } = await brainWith("")
  const { notices } = watch(brain, async () => [])
  await settle()
  await append(
    `${response(RESPONSE_AT)}${JSON.stringify({ type: "CHECKPOINT", input_tokens: 10, cache_read_tokens: 5 })}\n`,
  )

  await vi.waitFor(() => expect(notices).toEqual([{ type: "compacted", beforeTokens: 15 }]))
})

test("the process list reads this process with its parent and a start in the past", async () => {
  const own = (await listProcesses()).find((entry) => entry.pid === process.pid)

  expect(own).toMatchObject({ ppid: process.ppid })
  expect(own!.startedAt).toBeLessThanOrEqual(Date.now())
  expect(own!.startedAt).toBeGreaterThan(Date.now() - 3_600_000)
})

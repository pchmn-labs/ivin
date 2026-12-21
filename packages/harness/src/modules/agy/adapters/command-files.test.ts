import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test, vi } from "vitest"
import type { TaskNotice } from "../../acp/rules/task-extension.ts"
import ends from "../rules/fixtures/background-command-ends.jsonl?raw"
import step from "../rules/fixtures/background-command-step.jsonl?raw"
import { type ProcessEntry, watchCommands } from "./command-files.ts"

const SESSION = "94f163b8-a8d5-4ac5-8bd8-2fec511a4fa8"
const TASK = `${SESSION}/task-2`
const AGENT_PID = 500
const CALLED_AT = Date.parse("2026-12-21T14:53:21+01:00")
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
  return { brain, own }
}

const watch = (brain: string, processes: readonly ProcessEntry[]) => {
  const notices: TaskNotice[] = []
  stops.push(
    watchCommands(SESSION, (notice) => (notices.push(notice), true), AGENT_PID, {
      brain,
      pollMs: 10,
      processes: async () => processes,
    }),
  )
  return notices
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 40))

test("a command moved to the background after the watch starts takes the process groups Antigravity started for it, then ends with its message", async () => {
  const { brain, own } = await brainWith("")
  const notices = watch(brain, [
    { pid: 601, ppid: AGENT_PID, pgid: 601, startedAt: CALLED_AT + 200 },
    // A child started before the call, one that leads no group, and another program's process.
    { pid: 602, ppid: AGENT_PID, pgid: 602, startedAt: CALLED_AT - 5_000 },
    { pid: 603, ppid: AGENT_PID, pgid: 601, startedAt: CALLED_AT + 300 },
    { pid: 604, ppid: 1, pgid: 604, startedAt: CALLED_AT + 300 },
  ])
  await settle()
  await appendFile(join(own, "logs", "transcript_full.jsonl"), step)

  await vi.waitFor(() =>
    expect(notices).toEqual([
      expect.objectContaining({
        type: "command_started",
        taskId: TASK,
        command: "sleep 30",
        groups: [601],
      }),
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

test("the steps and messages already written belong to earlier runs and start or end nothing", async () => {
  const { brain, own } = await brainWith(step)
  await writeFile(join(own, "messages", "end.json"), canceled)
  const notices = watch(brain, [])
  await settle()

  expect(notices).toEqual([])
})

test("the process list reads this process with its parent, its group and a start in the past", async () => {
  const { listProcesses } = await import("./command-files.ts")
  const own = (await listProcesses()).find((entry) => entry.pid === process.pid)

  expect(own).toMatchObject({ ppid: process.ppid })
  expect(own!.startedAt).toBeLessThanOrEqual(Date.now())
  expect(own!.startedAt).toBeGreaterThan(Date.now() - 3_600_000)
})

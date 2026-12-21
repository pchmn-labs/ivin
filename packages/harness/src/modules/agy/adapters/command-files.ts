import { execFile } from "node:child_process"
import { stat } from "node:fs/promises"
import { join } from "node:path"
import { promisify } from "node:util"
import type { TaskNotice } from "../../acp/rules/task-extension.ts"
import { commandEndOf, commandStartOf } from "../rules/background-commands.ts"
import { AGY_BRAIN, linesAfter, listJson, readJson } from "./brain-files.ts"

const POLL_MS = 1_000
// `ps` gives a start time to the second, and the transcript a call's time to the second too.
const CLOCK_SLACK_MS = 1_000

export interface ProcessEntry {
  readonly pid: number
  readonly ppid: number
  readonly pgid: number
  readonly startedAt: number
}

// `ps`'s elapsed time, `[[dd-]hh:]mm:ss`, in milliseconds.
const elapsedMs = (etime: string) => {
  const [days, clock] = etime.includes("-") ? etime.split("-") : ["0", etime]
  const seconds = clock!
    .split(":")
    .map(Number)
    .reduce((total, part) => total * 60 + part, 0)
  return (Number(days) * 86_400 + seconds) * 1_000
}

export const listProcesses = async (): Promise<ProcessEntry[]> => {
  const { stdout } = await promisify(execFile)("ps", ["-axo", "pid=,ppid=,pgid=,etime="])
  const now = Date.now()
  return stdout.split("\n").flatMap((line) => {
    const [pid, ppid, pgid, etime] = line.trim().split(/\s+/)
    if (etime === undefined) return []
    return [
      {
        pid: Number(pid),
        ppid: Number(ppid),
        pgid: Number(pgid),
        startedAt: now - elapsedMs(etime),
      },
    ]
  })
}

const sizeOf = async (path: string) => {
  try {
    return (await stat(path)).size
  } catch {
    return 0
  }
}

// Antigravity runs each command of a command line as its own child, leading its own process group.
const groupsOf = (processes: readonly ProcessEntry[], agentPid: number, since: number) =>
  processes
    .filter(
      (entry) =>
        entry.ppid === agentPid &&
        entry.pgid === entry.pid &&
        entry.startedAt >= since - CLOCK_SLACK_MS,
    )
    .map((entry) => entry.pid)

// Follows the commands a session moves to the background, from its transcript step to the message that ends them.
export const watchCommands = (
  sessionId: string,
  notify: (notice: TaskNotice) => boolean,
  agentPid: number | undefined,
  {
    brain = AGY_BRAIN,
    pollMs = POLL_MS,
    processes = listProcesses,
  }: {
    brain?: string
    pollMs?: number
    processes?: () => Promise<readonly ProcessEntry[]>
  } = {},
): (() => void) => {
  const folder = join(brain, sessionId, ".system_generated")
  const transcript = join(folder, "logs", "transcript_full.jsonl")
  const messages = join(folder, "messages")
  // What is already written belongs to earlier runs, whose commands ended with their process.
  let offset: number | null = null
  let seen: Set<string> | null = null
  const open = new Set<string>()
  const held = new Set<number>()
  let busy = false
  let stopped = false

  const readStarts = async () => {
    if (offset === null) {
      offset = await sizeOf(transcript)
      return
    }
    const read = await linesAfter(transcript, offset)
    offset = read.offset
    for (const line of read.lines) {
      const start = commandStartOf(line)
      if (start === null || stopped) continue
      const groups =
        agentPid === undefined
          ? []
          : groupsOf(await processes(), agentPid, start.calledAt).filter((pid) => !held.has(pid))
      const took = notify({
        type: "command_started",
        taskId: start.taskId,
        command: start.command,
        output: start.output,
        outputFile: start.outputFile,
        groups,
      })
      if (!took) continue
      open.add(start.taskId)
      for (const pid of groups) held.add(pid)
    }
  }

  const readEnds = async () => {
    const names = await listJson(messages)
    if (seen === null) {
      seen = new Set(names)
      return
    }
    if (open.size === 0) return
    for (const name of names) {
      if (seen.has(name) || stopped) continue
      seen.add(name)
      const end = commandEndOf(await readJson(join(messages, name)))
      if (end === null || !open.has(end.taskId)) continue
      open.delete(end.taskId)
      notify({
        type: "ended",
        session: end.taskId,
        parent: end.taskId,
        outcome: end.outcome,
        error: null,
        summary: end.summary,
        ...(end.output === null ? {} : { output: end.output }),
      })
    }
  }

  const tick = () => {
    if (busy || stopped) return
    busy = true
    void readStarts()
      .then(readEnds)
      .catch(() => {})
      .finally(() => (busy = false))
  }
  const timer = setInterval(tick, pollMs)
  tick()
  return () => {
    stopped = true
    clearInterval(timer)
  }
}

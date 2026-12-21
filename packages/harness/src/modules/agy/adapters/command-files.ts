import { execFile } from "node:child_process"
import { stat } from "node:fs/promises"
import { join } from "node:path"
import { promisify } from "node:util"
import type { TaskNotice, TaskWatch } from "../../acp/rules/task-extension.ts"
import {
  type CommandStart,
  callsMadeAt,
  commandEndOf,
  commandStartOf,
} from "../rules/background-commands.ts"
import { AGY_BRAIN, linesAfter, listJson, readJson } from "./brain-files.ts"

const POLL_MS = 1_000
// A step whose call has not reached the run yet is retried for this many polls.
const START_TRIES = 10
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
// Each such child belongs to the open task whose call began last before it started.
const ownerOf = (startedAt: number, open: ReadonlyMap<string, number>) => {
  let owner: string | null = null
  let latest = -Infinity
  for (const [taskId, calledAt] of open)
    if (calledAt - CLOCK_SLACK_MS <= startedAt && calledAt > latest) {
      owner = taskId
      latest = calledAt
    }
  return owner
}

interface PendingStart {
  readonly start: CommandStart
  readonly calledAt: number
  tries: number
}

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
): Required<TaskWatch> => {
  const folder = join(brain, sessionId, ".system_generated")
  const transcript = join(folder, "logs", "transcript_full.jsonl")
  const messages = join(folder, "messages")
  // What is already written belongs to earlier runs, whose commands ended with their process.
  let offset: number | null = null
  let earlier: Set<string> | null = null
  const read = new Set<string>()
  let callsAt: number | null = null
  let pending: PendingStart[] = []
  // Each open task's command, to when its call began.
  const open = new Map<string, number>()
  let busy = false
  let stopped = false

  const offer = (entry: PendingStart) =>
    !stopped &&
    notify({
      type: "command_started",
      taskId: entry.start.taskId,
      command: entry.start.command,
      output: entry.start.output,
      outputFile: entry.start.outputFile,
    })

  const readStarts = async () => {
    if (offset === null) {
      offset = await sizeOf(transcript)
      return
    }
    const lines = await linesAfter(transcript, offset)
    offset = lines.offset
    for (const line of lines.lines) {
      callsAt = callsMadeAt(line) ?? callsAt
      const start = commandStartOf(line)
      if (start !== null) pending.push({ start, calledAt: callsAt ?? start.movedAt, tries: 0 })
    }
    pending = pending.filter((entry) => {
      if (offer(entry)) {
        open.set(entry.start.taskId, entry.calledAt)
        return false
      }
      return ++entry.tries < START_TRIES
    })
  }

  const readEnds = async () => {
    const names = await listJson(messages)
    if (earlier === null) {
      earlier = new Set(names)
      return
    }
    for (const name of names) {
      if (open.size === 0 || stopped) return
      if (earlier.has(name) || read.has(name)) continue
      const end = commandEndOf(await readJson(join(messages, name)))
      if (stopped) return
      const waiting = end !== null && pending.some((entry) => entry.start.taskId === end.taskId)
      // An end may be read before its call reached the run: it is read again until then.
      if (waiting) continue
      read.add(name)
      if (end !== null && !open.has(end.taskId)) continue
      if (end === null) continue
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

  const groupsOf = async (taskId: string): Promise<readonly number[]> => {
    if (agentPid === undefined || !open.has(taskId)) return []
    let entries: readonly ProcessEntry[]
    try {
      entries = await processes()
    } catch {
      return []
    }
    return entries
      .filter(
        (entry) =>
          entry.ppid === agentPid &&
          entry.pgid === entry.pid &&
          ownerOf(entry.startedAt, open) === taskId,
      )
      .map((entry) => entry.pid)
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
  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
    },
    groupsOf,
  }
}

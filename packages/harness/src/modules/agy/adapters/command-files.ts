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
  stepOf,
} from "../rules/background-commands.ts"
import { ownCompactions } from "../rules/compaction-steps.ts"
import { AGY_BRAIN, linesAfter, listJson, readJson } from "./brain-files.ts"

const POLL_MS = 1_000
// A step whose call has not reached the run yet, or an end whose start is not read yet, is retried for this many polls.
const TRIES = 10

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
// Each such child belongs to the open task whose call began last before it started. Times are known to the second:
// call times cut to it, `ps` start times rounded up to it, so a child within a second of a call may be its previous task's.
const ownersOf = (startedAt: number, open: ReadonlyMap<string, number>) => {
  const before = [...open].filter(([, calledAt]) => calledAt <= startedAt)
  const times = [...new Set(before.map(([, calledAt]) => calledAt))].sort((a, b) => b - a)
  const [latest, previous] = times
  if (latest === undefined) return []
  const kept = startedAt - latest < 1_000 && previous !== undefined ? [latest, previous] : [latest]
  return before.filter(([, calledAt]) => kept.includes(calledAt)).map(([taskId]) => taskId)
}

interface PendingStart {
  readonly start: CommandStart
  readonly calledAt: number
  tries: number
}

// Tails a session's transcript once for the commands it moves to the background, which its messages end,
// and for the compactions Antigravity makes on its own, of which it sends nothing over ACP.
export const watchTranscript = (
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
  const unmatched = new Map<string, number>()
  let callsAt: number | null = null
  let pending: PendingStart[] = []
  // Each open task's command, to when its call began.
  const open = new Map<string, number>()
  const compactionOf = ownCompactions()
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
      // The messages first: an end written between the two must not count as an earlier run's.
      earlier = new Set(await listJson(messages))
      offset = await sizeOf(transcript)
      return
    }
    const lines = await linesAfter(transcript, offset)
    offset = lines.offset
    for (const line of lines.lines) {
      const step = stepOf(line)
      const compaction = compactionOf(step)
      if (compaction !== null && !stopped) notify({ type: "compacted", ...compaction })
      callsAt = callsMadeAt(step) ?? callsAt
      const start = commandStartOf(step)
      if (start === null) continue
      pending.push({ start, calledAt: callsAt ?? start.movedAt, tries: 0 })
      // Antigravity runs a response's calls one after another: the next begins once this one went to the background.
      callsAt = start.movedAt
    }
    pending = pending.filter((entry) => {
      if (offer(entry)) {
        open.set(entry.start.taskId, entry.calledAt)
        return false
      }
      return ++entry.tries < TRIES
    })
  }

  const readEnds = async () => {
    if (earlier === null || open.size === 0) return
    const names = await listJson(messages)
    for (const name of names) {
      if (open.size === 0 || stopped) return
      if (earlier.has(name) || read.has(name)) continue
      const end = commandEndOf(await readJson(join(messages, name)))
      if (stopped) return
      if (end !== null && !open.has(end.taskId)) {
        // Its start may not be read yet, or its call not reached the run.
        const tries = (unmatched.get(name) ?? 0) + 1
        const waiting = pending.some((entry) => entry.start.taskId === end.taskId)
        if (waiting || tries < TRIES) unmatched.set(name, tries)
        else read.add(name)
        continue
      }
      read.add(name)
      unmatched.delete(name)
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

  const groupsOf = async (taskId: string): Promise<readonly number[] | null> => {
    if (agentPid === undefined || !open.has(taskId)) return null
    let entries: readonly ProcessEntry[]
    try {
      entries = await processes()
    } catch {
      return null
    }
    const groups: number[] = []
    for (const entry of entries) {
      if (entry.ppid !== agentPid || entry.pgid !== entry.pid) continue
      const owners = ownersOf(entry.startedAt, open)
      if (!owners.includes(taskId)) continue
      if (owners.length > 1) return null
      groups.push(entry.pid)
    }
    return groups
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

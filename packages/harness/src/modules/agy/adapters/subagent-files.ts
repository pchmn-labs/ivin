import { open, readdir, readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import type { TaskNotice } from "../../acp/rules/task-extension.ts"
import { NEW_RUN, readSteps, type SubagentRun } from "../rules/subagent-transcript.ts"

const AGY_BRAIN = join(homedir(), ".gemini", "antigravity-cli", "brain")
const POLL_MS = 1_000
// A subagent whose start names no call this run knows, such as one a workflow started, is given up after this many polls.
const START_TRIES = 30

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

const readJson = async (path: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown
  } catch {
    return null
  }
}

const listJson = async (folder: string): Promise<string[]> => {
  try {
    return (await readdir(folder)).filter((name) => name.endsWith(".json"))
  } catch {
    return []
  }
}

// The parent's first message to the subagent names the invoke_subagent call that sent it.
const startOf = async (brain: string, subagent: string) => {
  const folder = join(brain, subagent, ".system_generated", "messages")
  for (const name of await listJson(folder)) {
    const message = record(await readJson(join(folder, name)))
    const call = record(record(record(message["sourceMetadata"])["tool"])["toolCall"])
    if (call["name"] === "invoke_subagent" && typeof call["id"] === "string")
      return {
        toolCallId: call["id"],
        ...(typeof message["content"] === "string" ? { prompt: message["content"] } : {}),
      }
  }
  return null
}

// What the subagent last sent its parent, whole: its transcript cuts long arguments.
const resultOf = async (brain: string, parent: string, subagent: string) => {
  const folder = join(brain, parent, ".system_generated", "messages")
  let last: { readonly at: number; readonly content: string } | null = null
  for (const name of await listJson(folder)) {
    const message = record(await readJson(join(folder, name)))
    const { sender, timestamp, content } = message
    if (sender !== subagent || typeof content !== "string" || typeof timestamp !== "string")
      continue
    const at = Date.parse(timestamp)
    if (last === null || at > last.at) last = { at, content }
  }
  return last?.content ?? null
}

// The complete lines written after `offset`, and the offset after the last of them.
const linesAfter = async (path: string, offset: number) => {
  let file
  try {
    file = await open(path, "r")
  } catch {
    return { lines: [], offset }
  }
  try {
    const { size } = await file.stat()
    if (size <= offset) return { lines: [], offset }
    const buffer = Buffer.alloc(size - offset)
    await file.read(buffer, 0, buffer.length, offset)
    const end = buffer.lastIndexOf(0x0a)
    if (end === -1) return { lines: [], offset }
    const lines = buffer
      .subarray(0, end)
      .toString("utf8")
      .split("\n")
      .filter((line) => line !== "")
    return { lines, offset: offset + end + 1 }
  } finally {
    await file.close()
  }
}

interface Followed {
  readonly folder: string
  offset: number
  run: SubagentRun
}

// `notify` answers whether the agent's run took the notice.
export const watchSubagents = (
  sessionId: string,
  notify: (notice: TaskNotice) => boolean,
  { brain = AGY_BRAIN, pollMs = POLL_MS }: { brain?: string; pollMs?: number } = {},
): (() => void) => {
  const listed = join(brain, sessionId, ".system_generated", "subagents")
  // Those already there belong to earlier runs, whose calls started no task in this one.
  let earlier: Set<string> | null = null
  const followed = new Map<string, Followed>()
  const tries = new Map<string, number>()
  let busy = false
  let stopped = false

  const follow = async (subagent: string) => {
    const entry = followed.get(subagent)
    if (entry === undefined || entry.run.ended) return
    const read = await linesAfter(join(entry.folder, "logs", "transcript_full.jsonl"), entry.offset)
    entry.offset = read.offset
    const { run, notices } = readSteps(subagent, entry.run, read.lines)
    entry.run = run
    for (const notice of notices) {
      if (notice.type !== "ended") {
        notify(notice)
        continue
      }
      const result = await resultOf(brain, sessionId, subagent)
      notify(result === null ? notice : { ...notice, summary: result })
    }
  }

  const poll = async () => {
    const names = (await listJson(listed)).map((name) => name.slice(0, -".json".length))
    if (earlier === null) {
      earlier = new Set(names)
      return
    }
    for (const subagent of names) {
      if (stopped) return
      if (earlier.has(subagent)) continue
      if (!followed.has(subagent)) {
        const tried = tries.get(subagent) ?? 0
        if (tried >= START_TRIES) continue
        tries.set(subagent, tried + 1)
        // The message is written just after the subagent is listed, and the call may reach the run after both.
        const start = await startOf(brain, subagent)
        if (start === null) continue
        const descriptor = record(
          record(await readJson(join(listed, `${subagent}.json`)))["subagentDescriptor"],
        )
        const took = notify({
          type: "started",
          session: subagent,
          toolCallId: start.toolCallId,
          description: typeof descriptor["role"] === "string" ? descriptor["role"] : "Subagent",
          ...(start.prompt === undefined ? {} : { prompt: start.prompt }),
        })
        if (!took) continue
        followed.set(subagent, {
          folder: join(brain, subagent, ".system_generated"),
          offset: 0,
          run: NEW_RUN,
        })
      }
      await follow(subagent)
    }
  }

  const tick = () => {
    if (busy || stopped) return
    busy = true
    void poll()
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

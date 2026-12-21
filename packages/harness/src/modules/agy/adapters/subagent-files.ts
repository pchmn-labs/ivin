import { join } from "node:path"
import type { TaskNotice } from "../../acp/rules/task-extension.ts"
import { AGY_BRAIN, linesAfter, listJson, readJson } from "./brain-files.ts"
import { NEW_RUN, readSteps, type SubagentRun } from "../rules/subagent-transcript.ts"

const POLL_MS = 1_000
// A subagent whose start names no call this run knows, such as one a workflow started, is given up after this many polls.
const START_TRIES = 30

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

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

interface Sent {
  readonly sender: unknown
  readonly at: number
}

// What a subagent last sent its parent, whole: its transcript cuts long arguments.
// Each message is read once for who sent it; only the one returned is read again, for its content.
const parentMessages = (folder: string) => {
  const sent = new Map<string, Sent | null>()
  const contentOf = async (name: string) => {
    const content = record(await readJson(join(folder, name)))["content"]
    return typeof content === "string" ? content : null
  }
  return async (subagent: string) => {
    for (const name of await listJson(folder)) {
      if (sent.has(name)) continue
      const message = await readJson(join(folder, name))
      // Unreadable: maybe still being written, so read again next time.
      if (message === null) continue
      const { sender, timestamp, content } = record(message)
      sent.set(
        name,
        typeof content === "string" && typeof timestamp === "string"
          ? { sender, at: Date.parse(timestamp) }
          : null,
      )
    }
    let last: { readonly name: string; readonly at: number } | null = null
    for (const [name, message] of sent)
      if (message?.sender === subagent && (last === null || message.at > last.at))
        last = { name, at: message.at }
    return last === null ? null : contentOf(last.name)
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
  // Ended or given up: kept by name only, so their runs are not held.
  const done = new Set<string>()
  const resultOf = parentMessages(join(brain, sessionId, ".system_generated", "messages"))
  let busy = false
  let stopped = false

  const follow = async (subagent: string) => {
    const entry = followed.get(subagent)
    if (entry === undefined) return
    const read = await linesAfter(join(entry.folder, "logs", "transcript_full.jsonl"), entry.offset)
    entry.offset = read.offset
    const { run, notices } = readSteps(subagent, entry.run, read.lines)
    entry.run = run
    if (run.ended) {
      followed.delete(subagent)
      done.add(subagent)
    }
    for (const notice of notices) {
      if (notice.type !== "ended") {
        notify(notice)
        continue
      }
      const result = await resultOf(subagent)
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
      if (earlier.has(subagent) || done.has(subagent)) continue
      if (!followed.has(subagent)) {
        const tried = (tries.get(subagent) ?? 0) + 1
        if (tried > START_TRIES) {
          tries.delete(subagent)
          done.add(subagent)
          continue
        }
        tries.set(subagent, tried)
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
        tries.delete(subagent)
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

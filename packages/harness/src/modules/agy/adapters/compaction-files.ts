import { stat } from "node:fs/promises"
import { join } from "node:path"
import type { TaskNotice } from "../../acp/rules/task-extension.ts"
import { ownCompactions } from "../rules/compaction-steps.ts"
import { AGY_BRAIN, linesAfter } from "./brain-files.ts"

const POLL_MS = 1_000

// Antigravity sends nothing over ACP when it compacts on its own: its transcript gets a checkpoint step.
export const watchCompactions = (
  sessionId: string,
  notify: (notice: TaskNotice) => boolean,
  { brain = AGY_BRAIN, pollMs = POLL_MS }: { brain?: string; pollMs?: number } = {},
): (() => void) => {
  const transcript = join(brain, sessionId, ".system_generated", "logs", "transcript_full.jsonl")
  const compactionOf = ownCompactions()
  // What is already written belongs to earlier runs.
  let offset: number | null = null
  let busy = false
  let stopped = false

  const poll = async () => {
    if (offset === null) {
      offset = await stat(transcript).then(
        (file) => file.size,
        () => 0,
      )
      return
    }
    const read = await linesAfter(transcript, offset)
    offset = read.offset
    for (const line of read.lines) {
      const compaction = compactionOf(line)
      if (compaction !== null && !stopped) notify({ type: "compacted", ...compaction })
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

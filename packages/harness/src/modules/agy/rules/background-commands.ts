import type { TaskOutcome } from "@ivin/contracts/transcript"

export interface CommandStart {
  readonly taskId: string
  readonly command: string
  readonly output: string
  readonly outputFile: string
  // When the command went to the background, in milliseconds.
  readonly movedAt: number
}

export interface CommandEnd {
  readonly taskId: string
  readonly outcome: TaskOutcome
  readonly summary: string
  readonly output: string | null
}

const STARTED =
  /^Created At: (\S+)\n(Tool is running as a background task with task id: (\S+)\nTask Description: ([\s\S]*?)\nTask logs are available at: file:\/\/(\S+)[\s\S]*)$/
const ENDED = /^Task id "([^"]+)" (finished|was canceled) with result:\n([\s\S]*)$/
const EXIT_CODE = /Command exited with code (\d+)\./
const OUTPUT_MARK = "\n\nCommand output:\n"
const LOG_LINE = /\n?Log: file:\/\/\S+\s*$/

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

export type TranscriptStep = Readonly<Record<string, unknown>>

export const stepOf = (line: string): TranscriptStep => {
  try {
    return record(JSON.parse(line))
  } catch {
    return {}
  }
}

// When a model response that calls tools was written: its calls begin then.
export const callsMadeAt = (step: TranscriptStep): number | null => {
  if (step["type"] !== "PLANNER_RESPONSE" || !Array.isArray(step["tool_calls"])) return null
  const at = typeof step["created_at"] === "string" ? Date.parse(step["created_at"]) : NaN
  return Number.isNaN(at) ? null : at
}

// A transcript step that says a call's command went on in the background.
export const commandStartOf = (step: TranscriptStep): CommandStart | null => {
  if (step["type"] !== "GENERIC" || step["status"] !== "RUNNING") return null
  const content = step["content"]
  if (typeof content !== "string") return null
  const match = STARTED.exec(content)
  if (match === null) return null
  const [, movedAt, output, taskId, command, outputFile] = match
  return {
    taskId: taskId!,
    command: command!,
    output: output!,
    outputFile: outputFile!,
    movedAt: Date.parse(movedAt!),
  }
}

// The message Antigravity sends itself when a background command ends.
export const commandEndOf = (message: unknown): CommandEnd | null => {
  const { sender, content } = record(message)
  if (typeof sender !== "string" || typeof content !== "string") return null
  const match = ENDED.exec(content)
  if (match === null || match[1] !== sender) return null
  const [, taskId, verb, full] = match
  const result = full!.replace(LOG_LINE, "")
  const at = result.indexOf(OUTPUT_MARK)
  const summary = (at === -1 ? result : result.slice(0, at)).trim()
  const output = at === -1 ? null : result.slice(at + OUTPUT_MARK.length)
  const code = EXIT_CODE.exec(summary)?.[1]
  return {
    taskId,
    outcome:
      verb === "was canceled"
        ? "stopped"
        : code !== undefined && code !== "0"
          ? "failed"
          : "completed",
    summary,
    output,
  }
}

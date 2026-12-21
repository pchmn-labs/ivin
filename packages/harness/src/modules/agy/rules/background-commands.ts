import type { TaskOutcome } from "@ivin/contracts/transcript"

export interface CommandStart {
  readonly taskId: string
  readonly command: string
  readonly output: string
  readonly outputFile: string
  // When the call began, in milliseconds.
  readonly calledAt: number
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

// A transcript step that says a call's command went on in the background.
export const commandStartOf = (line: string): CommandStart | null => {
  let step: Record<string, unknown>
  try {
    step = record(JSON.parse(line))
  } catch {
    return null
  }
  if (step["type"] !== "GENERIC" || step["status"] !== "RUNNING") return null
  const content = step["content"]
  if (typeof content !== "string") return null
  const match = STARTED.exec(content)
  if (match === null) return null
  const [, calledAt, output, taskId, command, outputFile] = match
  return {
    taskId: taskId!,
    command: command!,
    output: output!,
    outputFile: outputFile!,
    calledAt: Date.parse(calledAt!),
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

import type { TaskKind, TaskOutcome } from "@ivin/contracts/transcript"

// A finished tool call, as the decoder holds it.
export interface FinishedCall {
  readonly name: string
  readonly input: unknown
  readonly rawOutput: unknown
  readonly output: string
}

export interface StartedTask {
  readonly taskId: string
  readonly kind: TaskKind
  readonly description: string
  readonly prompt?: string
  readonly outputFile: string | null
  // The process a command runs in, which ivin watches since the agent reports no end to it.
  readonly pid: number | null
}

// `session` is the agent's own session for a subagent; `parent` is the one that started it.
export type TaskNotice =
  | {
      readonly type: "update"
      readonly session: string
      readonly parent: string
      readonly update: unknown
    }
  | {
      readonly type: "ended"
      readonly session: string
      readonly parent: string
      readonly outcome: TaskOutcome
      readonly error: string | null
    }

// What an agent's ACP extensions say about the tasks it runs in the background.
export interface AcpTaskExtension {
  // Added to the client capabilities ivin sends at initialize.
  readonly clientMeta: Readonly<Record<string, unknown>>
  // The task a call left running when it finished, read from its result.
  readonly started: (call: FinishedCall) => StartedTask | null
  // A notification the agent sends about a subagent's work or end.
  readonly notice: (method: string, params: unknown) => TaskNotice | null
}

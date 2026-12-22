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
      readonly type: "started"
      readonly session: string
      // The call that started the subagent.
      readonly toolCallId: string
      readonly description: string
      readonly prompt?: string
    }
  | {
      readonly type: "update"
      readonly session: string
      readonly parent: string
      readonly update: unknown
    }
  | {
      // A command the agent moved to the background, which ivin learnt of outside ACP.
      readonly type: "command_started"
      readonly taskId: string
      // The command line, as the call's input names it.
      readonly command: string
      // What the agent told the model when the command went to the background.
      readonly output: string
      readonly outputFile: string | null
    }
  | {
      // A compaction the agent made on its own, which ivin learnt of outside ACP.
      readonly type: "compacted"
      readonly beforeTokens: number | null
    }
  | {
      readonly type: "ended"
      readonly session: string
      readonly parent: string
      readonly outcome: TaskOutcome
      readonly error: string | null
      readonly summary?: string
      // A command's output as it stood at the end.
      readonly output?: string
    }

// What an agent's ACP extensions say about the tasks it runs in the background.
export interface AcpTaskExtension {
  // Added to the client capabilities ivin sends at initialize.
  readonly clientMeta: Readonly<Record<string, unknown>>
  // The task a call left running when it finished, read from its result.
  readonly started: (call: FinishedCall) => StartedTask | null
  // A notification the agent sends about a subagent's work or end.
  readonly notice: (method: string, params: unknown) => TaskNotice | null
  // A subagent's call the agent also reports in its own session; only its approval shows there.
  readonly reportedApart?: (toolCallId: string) => boolean
  // The command line a call runs, for a call a `command_started` notice may name.
  readonly commandOf?: (input: unknown) => string | null
  // The agent reports no end for a subagent whose session ivin closed.
  readonly closeEndsSilently?: boolean
}

// What follows the tasks a session starts outside ACP.
export interface TaskWatch {
  readonly stop: () => void
  // The process groups a command task runs in now, which a stop signals; null when they cannot be told.
  readonly groupsOf?: (taskId: string) => Promise<readonly number[] | null>
}

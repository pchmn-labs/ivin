import type { HarnessProgram } from "@ivin/contracts/server"
import type { AgentCommand, Harness, HarnessRunOptions, RunOptions } from "@ivin/contracts/session"
import type {
  HarnessOutput,
  ImageData,
  QuestionAnswer,
  TodoStatus,
  ToolKind,
} from "@ivin/contracts/transcript"
import { Context, Data, type Effect, type Scope, type Stream } from "effect"

export class HarnessError extends Data.TaggedError("HarnessError")<{
  readonly message: string
  readonly cause?: unknown
}> {}

// An MCP server the agent starts over stdio; the agent asks no approval for its tools.
export interface McpServer {
  readonly name: string
  readonly command: string
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
  // An agent that names a call only by the tool's name is let through for these names alone.
  readonly tools: readonly string[]
}

export interface StartInput {
  readonly sessionId: string
  readonly cwd: string
  // Folders besides `cwd` the agent may read and change, at their real paths.
  readonly extraDirectories: readonly string[]
  readonly options: RunOptions
  readonly providerSessionId: string | null
  // A user message whose turn the conversation forgets: the agent resumes as it was before it.
  readonly dropTurn?: string | null
  // Added to the agent's process environment, under the variables the user set for the harness.
  readonly env?: Readonly<Record<string, string>>
  readonly mcpServers?: readonly McpServer[]
  // Left out means true.
  readonly promptSuggestions?: boolean
  // False stops asking the agent for its thinking text. Left out means true.
  readonly thinkingText?: boolean
  // False keeps the conversation out of the harness's own history. Left out means true.
  readonly persist?: boolean
  // Called with each message exchanged with the agent, before decoding, as one line of the harness's fixture format.
  readonly record?: (line: string) => void
}

export interface UserMessage {
  readonly id: string
  readonly text: string
  readonly images: readonly ImageData[]
}

export interface ApprovalDecision {
  readonly requestId: string
  readonly allow: boolean
  // The choice picked on an approval a plugin asked for.
  readonly choice?: string
}

export interface QuestionAnswers {
  readonly requestId: string
  readonly answers: readonly QuestionAnswer[] | null
}

export type RequestAnswer = ApprovalDecision | QuestionAnswers

export interface ToolUse {
  readonly name: string
  readonly input: unknown
}

export interface ToolOutcome {
  readonly output: string
}

// What a successful tool call did to where the agent works.
// `folder_switch`: the agent itself now works in `path`; `shell`: a command, which may create a worktree.
export type ToolActivity =
  | { readonly type: "folder_switch"; readonly path: string }
  | { readonly type: "shell"; readonly command: string }
  | { readonly type: "other"; readonly text: string }

// What a successful tool call did to its agent's to-do list.
// An `id` is the harness's own; a harness that sends the whole list gives none.
export type TodoChange =
  | {
      readonly type: "list"
      readonly todos: readonly { readonly text: string; readonly status: TodoStatus }[]
    }
  | { readonly type: "add"; readonly id: string; readonly text: string }
  | {
      readonly type: "update"
      readonly id: string
      readonly text?: string
      readonly status?: TodoStatus
    }
  | { readonly type: "remove"; readonly id: string }

// A turn a message opened, or one the agent opened itself, named by the last message read before it.
export type TurnRef = { readonly openedBy: string } | { readonly after: string | null }

export interface HarnessRun {
  readonly events: Stream.Stream<HarnessOutput, HarnessError>
  readonly send: (message: UserMessage) => Effect.Effect<void, HarnessError>
  readonly respond: (answer: RequestAnswer) => Effect.Effect<void, HarnessError>
  // Does nothing once the agent has started a turn after `turn`.
  readonly interrupt: (turn: TurnRef) => Effect.Effect<void>
  // Stops one background task and keeps the turn and the other tasks.
  readonly stopTask: (taskId: string) => Effect.Effect<void>
  // Takes a sent message out of the agent's queue; false when the agent already read it.
  readonly withdraw: (messageId: string) => Effect.Effect<boolean, HarnessError>
}

export interface ProgramUpdates {
  readonly installedVersion: Effect.Effect<string, HarnessError>
  // The version `update` would bring to a program now at `installed`.
  readonly latestVersion: (installed: string) => Effect.Effect<string, HarnessError>
  // Runs the harness's own update command.
  readonly update: Effect.Effect<void, HarnessError>
}

export class HarnessProvider extends Context.Service<
  HarnessProvider,
  {
    readonly id: Harness
    readonly runOptions: Effect.Effect<HarnessRunOptions>
    readonly program: Effect.Effect<HarnessProgram | null>
    // Null for a harness that runs no program.
    readonly updates: ProgramUpdates | null
    // The folder the harness reads the user's skills from; null for a harness that takes none.
    readonly skillsFolder: Effect.Effect<string | null>
    // One prompt, one reply, from a small model, outside any session; null for a harness that has none.
    readonly completeText: ((prompt: string) => Effect.Effect<string, HarnessError>) | null
    // What the user can send as `/name` in `cwd` with these extra directories, kept until a run with both lists other names; null for a harness that has none.
    readonly listCommands:
      | ((
          cwd: string,
          extraDirectories: readonly string[],
        ) => Effect.Effect<readonly AgentCommand[], HarnessError>)
      | null
    // Drops what `listCommands` kept for a folder within `folder`, which is gone.
    readonly forgetFolder: (folder: string) => Effect.Effect<void>
    readonly start: (input: StartInput) => Effect.Effect<HarnessRun, HarnessError, Scope.Scope>
    // The end of a file the agent writes a background task's output to; empty when it cannot be read.
    readonly readTaskOutput: (path: string) => Effect.Effect<string>
    // The files and folders the agent itself keeps for this conversation, those that exist.
    readonly providerFiles: (providerSessionId: string) => Effect.Effect<readonly string[]>
    readonly toolActivity: (call: ToolUse, result: ToolOutcome) => ToolActivity
    readonly toolKind: (name: string) => ToolKind
    // Null for a call that changed no to-do list.
    readonly todoChange: (call: ToolUse, result: ToolOutcome) => TodoChange | null
  }
>()("ivin/harness/HarnessProvider") {}

import type {
  BackgroundTask,
  FirstMessageFailure,
  Harness,
  RelaunchFailure,
  RenamedBy,
  RunOptions,
  Session,
  SessionStatus,
  PendingMessage,
  WaitingFor,
} from "@ivin/contracts/session"
import { Context, type Effect } from "effect"

export class SessionStore extends Context.Service<
  SessionStore,
  {
    readonly insert: (session: Session) => Effect.Effect<void>
    readonly findById: (id: string) => Effect.Effect<Session | null>
    // Archived sessions included.
    readonly listByProject: (projectPath: string) => Effect.Effect<readonly Session[]>
    // Archived sessions included, of every project.
    readonly listAll: Effect.Effect<readonly Session[]>
    // False, title unchanged, when the agent renames a session the user named.
    readonly rename: (id: string, title: string, by: RenamedBy) => Effect.Effect<boolean>
    // No-op once the title was set by a first message or a rename.
    readonly setTitleIfUnset: (id: string, title: string) => Effect.Effect<void>
    // False, title unchanged, unless the title is still the first message's.
    readonly replaceMessageTitle: (id: string, title: string) => Effect.Effect<boolean>
    readonly providerSessionId: (id: string) => Effect.Effect<string | null>
    readonly setProviderSessionId: (
      id: string,
      harness: Harness,
      providerSessionId: string,
    ) => Effect.Effect<void>
    readonly droppedTurn: (id: string) => Effect.Effect<string | null>
    readonly setDroppedTurn: (id: string, messageId: string | null) => Effect.Effect<void>
    // The turn runs until the status is `idle`, `in_background` or `failed`.
    readonly setTurn: (id: string, turn: number) => Effect.Effect<void>
    readonly setRunOptions: (id: string, options: RunOptions) => Effect.Effect<void>
    // Forgets the agent conversation and the confirmed run options, which belong to the old harness.
    readonly setHarness: (id: string, harness: Harness, options: RunOptions) => Effect.Effect<void>
    // The options of the last run whose first turn ended without an error.
    readonly confirmedRunOptions: (id: string) => Effect.Effect<RunOptions | null>
    readonly setConfirmedRunOptions: (id: string, options: RunOptions) => Effect.Effect<void>
    readonly setRelaunchFailure: (
      id: string,
      failure: RelaunchFailure | null,
    ) => Effect.Effect<void>
    readonly setFirstMessageFailure: (
      id: string,
      failure: FirstMessageFailure | null,
    ) => Effect.Effect<void>
    readonly addPendingMessage: (id: string, message: PendingMessage) => Effect.Effect<void>
    // Null when the message is not pending, such as one that started a turn.
    readonly takePendingMessage: (
      id: string,
      messageId: string,
    ) => Effect.Effect<PendingMessage | null>
    readonly pendingMessages: (id: string) => Effect.Effect<readonly PendingMessage[]>
    readonly markPendingUnread: (id: string) => Effect.Effect<void>
    readonly markPendingMessageUnread: (id: string, messageId: string) => Effect.Effect<void>
    readonly addUnreadMessage: (id: string, message: PendingMessage) => Effect.Effect<void>
    readonly clearUnreadMessages: (id: string) => Effect.Effect<void>
    readonly setPromptSuggestion: (id: string, text: string | null) => Effect.Effect<void>
    readonly setWorkingFolder: (
      id: string,
      workingFolder: string,
      branch: string | null,
      // Omitted: the session is in a worktree when its folder is not the project's.
      inWorktree?: boolean,
    ) => Effect.Effect<void>
    // No-op when the session has moved out of `workingFolder`, the folder the branch was read in.
    readonly setBranch: (
      id: string,
      workingFolder: string,
      branch: string | null,
    ) => Effect.Effect<void>
    // Cleared by the next `setWorkingFolder`. False when the session has moved to another folder.
    readonly markWorkingFolderDeleted: (id: string, workingFolder: string) => Effect.Effect<boolean>
    // Keeps `statusChangedAt` when the status is already `status`.
    readonly setStatus: (
      id: string,
      status: SessionStatus,
      at: Session["statusChangedAt"],
      waitingFor?: WaitingFor,
    ) => Effect.Effect<void>
    // False unless the session is unseen since the status change at `statusChangedAt`.
    readonly markSeen: (
      id: string,
      statusChangedAt: Session["statusChangedAt"],
    ) => Effect.Effect<boolean>
    readonly setBackgroundTasks: (
      id: string,
      tasks: readonly BackgroundTask[],
    ) => Effect.Effect<void>
    // No run survives a connection, so a session left working or waiting is idle again, its pending messages unread.
    readonly resetRunning: Effect.Effect<readonly string[]>
    readonly setArchivedAt: (id: string, at: Session["archivedAt"]) => Effect.Effect<void>
    // Erases the session, its transcript and its tab in one transaction.
    readonly delete: (id: string) => Effect.Effect<void>
  }
>()("ivin/server/SessionStore") {}

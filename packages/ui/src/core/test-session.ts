import { DateTime } from "effect"
import type { Session } from "@ivin/contracts/session"

// For tests outside this package, such as plugins', which cannot import effect.
export const testDateTime = (epochMillis: number) => DateTime.makeUnsafe(epochMillis)

export const makeTestSession = (
  session: Pick<Session, "id" | "title"> & Partial<Session>,
): Session => ({
  projectPath: "/p",
  workingFolder: session.projectPath ?? "/p",
  inWorktree: false,
  branch: "main",
  started: true,
  workingFolderDeleted: false,
  harness: "claude",
  providerSessionId: null,
  model: "sonnet",
  effort: "high",
  permissionMode: "manual",
  relaunchFailure: null,
  parentSessionId: null,
  firstMessageFailure: null,
  pendingMessages: [],
  unreadMessages: [],
  promptSuggestion: null,
  backgroundTasks: [],
  status: "idle",
  statusChangedAt: DateTime.makeUnsafe(0),
  unseen: false,
  createdAt: DateTime.makeUnsafe(0),
  lastActivityAt: DateTime.makeUnsafe(0),
  archivedAt: null,
  lastImageNumber: 0,
  turn: 0,
  turnRunning: false,
  waitingFor: null,
  ...session,
})

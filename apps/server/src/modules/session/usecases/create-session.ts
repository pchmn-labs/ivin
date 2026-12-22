import type { Session } from "@ivin/contracts/session"
import { DateTime, Effect } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { newSessionProvider, newSessionRunOptionsOf } from "./session-harness.ts"
import { SessionStore } from "./session-store.ts"

export const defaultTitle = "New session"

export const createSession = (projectPath: string) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const git = yield* Git
    const provider = yield* newSessionProvider(projectPath)
    const now = yield* DateTime.now
    const workspace = isWorkspaceFile(projectPath)
    const session: Session = {
      id: crypto.randomUUID(),
      projectPath,
      workingFolder: projectPath,
      inWorktree: false,
      branch: workspace ? null : yield* git.currentBranch(projectPath),
      started: false,
      workingFolderDeleted: false,
      title: defaultTitle,
      harness: provider.id,
      providerSessionId: null,
      ...(yield* newSessionRunOptionsOf(projectPath, provider)),
      relaunchFailure: null,
      firstMessageFailure: null,
      pendingMessages: [],
      unreadMessages: [],
      promptSuggestion: null,
      backgroundTasks: [],
      status: "idle",
      waitingFor: null,
      statusChangedAt: now,
      unseen: false,
      createdAt: now,
      lastActivityAt: now,
      archivedAt: null,
      lastImageNumber: 0,
      turn: 0,
    }
    yield* store.insert(session)
    yield* (yield* PluginBridge).publishLife({ kind: "session.created", session })
    return session
  })

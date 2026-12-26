import type { RunOptions, Session } from "@ivin/contracts/session"
import type { Provider } from "@ivin/harness"
import { DateTime, Effect } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { newSessionProvider, newSessionRunOptionsOf } from "./session-harness.ts"
import { SessionStore } from "./session-store.ts"

export const defaultTitle = "New session"

export interface ChildOf {
  readonly parentSessionId: string
  // Omitted, as the options: what a new session of the project takes.
  readonly provider?: Provider
  readonly options?: RunOptions
  // Omitted: where a new session of the project starts.
  readonly folder?: Pick<Session, "workingFolder" | "inWorktree" | "branch">
}

export const createSession = (projectPath: string, child?: ChildOf) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const git = yield* Git
    const provider = child?.provider ?? (yield* newSessionProvider(projectPath))
    const now = yield* DateTime.now
    const workspace = isWorkspaceFile(projectPath)
    const session: Session = {
      id: crypto.randomUUID(),
      parentSessionId: child?.parentSessionId ?? null,
      projectPath,
      workingFolder: projectPath,
      inWorktree: false,
      branch: workspace ? null : yield* git.currentBranch(projectPath),
      ...child?.folder,
      started: false,
      workingFolderDeleted: false,
      title: defaultTitle,
      harness: provider.id,
      providerSessionId: null,
      ...(child?.options ?? (yield* newSessionRunOptionsOf(projectPath, provider))),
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
      turnRunning: false,
    }
    yield* store.insert(session)
    yield* (yield* PluginBridge).publishLife({ kind: "session.created", session })
    return session
  })

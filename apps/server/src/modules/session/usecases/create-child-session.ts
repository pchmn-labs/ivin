import { ProjectNotTrusted } from "@ivin/contracts/project"
import {
  type ChildWorkingFolder,
  type Harness,
  RunOptionNotOffered,
  type RunOptions,
  type Session,
  SessionCreationDenied,
  SessionNotFound,
  SessionOutOfReach,
  type WorkingFolderChoice,
} from "@ivin/contracts/session"
import { Effect } from "effect"
import { logFailure } from "../../log/usecases/log-error.ts"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { projectTrusted } from "../../project/usecases/project-trusted.ts"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { setSetting } from "../../setting/usecases/set-setting.ts"
import { type ChildCreation, creationApproval, descendantsOf } from "../rules/child-creation.ts"
import { newSessionRunOptions, unofferedRequest } from "../rules/run-options.ts"
import { createSession } from "./create-session.ts"
import { deleteSession } from "./delete-session.ts"
import { type SentBy, sendMessage } from "./send-message.ts"
import { pastDepthNote } from "./send-to-session.ts"
import { SessionFeed } from "./session-feed.ts"
import { installedProvider, newSessionProvider, runDefaultsFor } from "./session-harness.ts"
import { sessionProjectFolder } from "./session-project-folder.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"
import { SessionTabs } from "./session-tabs.ts"
import { sessionFolderTrusted } from "./session-trust.ts"

export interface ChildRequest {
  readonly parentSessionId: string
  readonly text: string
  readonly harness?: Harness | undefined
  readonly model?: string | undefined
  readonly effort?: string | undefined
  readonly permissionMode?: string | undefined
  readonly workingFolder?: ChildWorkingFolder | undefined
}

const requestedOptions = ({
  model,
  effort,
  permissionMode,
}: ChildRequest): Partial<RunOptions> => ({
  ...(model !== undefined && { model }),
  ...(effort !== undefined && { effort }),
  ...(permissionMode !== undefined && { permissionMode }),
})

const providerAndOptions = (parent: Session, request: ChildRequest) =>
  Effect.gen(function* () {
    const harness = request.harness ?? (yield* newSessionProvider(parent.projectPath)).id
    const provider = yield* installedProvider({ id: parent.id, harness })
    const offered = yield* provider.runOptions
    const requested = requestedOptions(request)
    const options = newSessionRunOptions(offered, [
      { model: null, effort: null, permissionMode: null, ...requested },
      ...(yield* runDefaultsFor(parent.projectPath, provider)),
    ])
    const unoffered = unofferedRequest(offered, requested, options)
    if (unoffered !== null) return yield* new RunOptionNotOffered(unoffered)
    return { provider, offered, options }
  })

const checkTrust = (parent: Session, workingFolder: ChildWorkingFolder) =>
  Effect.gen(function* () {
    const trusted =
      workingFolder.kind === "parent"
        ? yield* sessionFolderTrusted(parent)
        : yield* projectTrusted(parent.projectPath)
    if (trusted) return
    const path = workingFolder.kind === "parent" ? parent.workingFolder : parent.projectPath
    return yield* new ProjectNotTrusted({ path })
  })

// Asks for the user's approval when one is needed, and returns who the first message is sent by.
const approved = (parent: Session, creation: ChildCreation) =>
  Effect.gen(function* () {
    const runs = yield* SessionRuns
    const sender = { _tag: "session" as const, sessionId: parent.id, title: parent.title }
    // No agent at work: the user ran the command in the session's terminal, so nothing asks.
    if (!(yield* runs.acting(parent.id))) return { sender, opensChild: true }
    const { agents } = yield* (yield* CurrentSettings).get
    const chainDepth = (yield* runs.chainDepth(parent.id)) + 1
    const limit = agents.sessionMessageDepth
    const pastDepth = limit > 0 && chainDepth > limit
    const isChild = parent.parentSessionId !== null
    if (agents.sessionCreation === "allow" && !isChild && !pastDepth)
      return { sender, chainDepth, opensChild: true }
    const choice = yield* runs.ask(
      parent.id,
      creationApproval(creation, {
        note: pastDepth ? pastDepthNote(limit) : null,
        offerAlways: !isChild && !pastDepth,
      }),
    )
    if (choice === null || choice === "deny")
      return yield* new SessionCreationDenied({ parentSessionId: parent.id })
    if (choice === "always") {
      yield* setSetting("agents.sessionCreation", "allow").pipe(
        Effect.catchCause((cause) => logFailure("allow agents to create sessions", cause)),
      )
    }
    // The user answering counts as their message in the chain.
    return { sender, chainDepth: pastDepth ? 1 : chainDepth, opensChild: true }
  })

const folderChoice = (parent: Session, workingFolder: ChildWorkingFolder) =>
  Effect.gen(function* () {
    if (workingFolder.kind === "parent") {
      // A workspace's working folder is no repository: picking it is what gives the child its branch.
      return isWorkspaceFile(parent.projectPath) && parent.inWorktree
        ? ({ kind: "existing_worktree", path: parent.workingFolder } as const)
        : undefined
    }
    const folder = yield* sessionProjectFolder(parent)
    return {
      kind: "new_worktree",
      ...(folder !== null && { folder }),
      ...(workingFolder.from === "parent_commit" && { fromSessionId: parent.id }),
    } satisfies WorkingFolderChoice
  })

const openTab = (child: Session, parentId: string) =>
  Effect.gen(function* () {
    const { projects } = yield* (yield* ProjectStore).listOpen
    if (!projects.some(({ path }) => path === child.projectPath)) return
    const sessions = yield* (yield* SessionStore).listByProject(child.projectPath)
    // Before the tab: the window draws a tab only for a session it knows.
    yield* (yield* SessionFeed).publish(child.id)
    yield* (yield* SessionTabs).openAfterParent(child, parentId, descendantsOf(sessions, parentId))
  })

export const createChildSession = (request: ChildRequest) =>
  Effect.gen(function* () {
    const { parentSessionId, text, workingFolder = { kind: "parent" } } = request
    const parent = yield* (yield* SessionStore).findById(parentSessionId)
    if (parent === null) return yield* new SessionNotFound({ sessionId: parentSessionId })
    if (parent.archivedAt !== null)
      return yield* new SessionOutOfReach({ sessionId: parentSessionId, reason: "archived" })
    const { provider, offered, options } = yield* providerAndOptions(parent, request)
    yield* checkTrust(parent, workingFolder)
    const sentBy: SentBy = yield* approved(parent, {
      harness: provider.id,
      offered,
      options,
      workingFolder,
      parentFolder: parent.workingFolder,
      text,
    })
    const create = Effect.gen(function* () {
      const choice = yield* folderChoice(parent, workingFolder)
      const { id } = yield* createSession(parent.projectPath, {
        parentSessionId,
        provider,
        options,
        ...(workingFolder.kind === "parent" && {
          folder: {
            workingFolder: parent.workingFolder,
            inWorktree: parent.inWorktree,
            branch: parent.branch,
          },
        }),
      })
      const child = yield* sendMessage(id, crypto.randomUUID(), text, [], choice, sentBy).pipe(
        // The agent reads why and may try again, so a child that never started is not kept.
        Effect.tapError(() => deleteSession(id).pipe(Effect.ignore)),
      )
      // After the send, so the user cannot write the child's first message from its tab.
      yield* openTab(child, parentSessionId)
      return child
    })
    // Once allowed, the child is created even when the client stops waiting.
    return yield* Effect.uninterruptible(create)
  })

import { type Session, type WorkingFolderChoice, WorktreeNotCreated } from "@ivin/contracts/session"
import type { HarnessEvent } from "@ivin/contracts/transcript"
import { DateTime, Effect } from "effect"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import {
  createWorkspaceWorkingFolder,
  type WorkspaceFolderFailed,
  type WorktreeCreationError,
} from "../../worktree/usecases/create-workspace-working-folder.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { checkoutStart } from "../../worktree/rules/workspace-folder.ts"
import { createWorktree } from "../../worktree/usecases/create-worktree.ts"
import { Git, GitError } from "../../worktree/usecases/git.ts"
import {
  listCheckoutWorktreesOrNone,
  listWorktreesOrNone,
} from "../../worktree/usecases/list-worktrees.ts"
import { lastCommitsOf } from "./last-commits.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"
import { SessionMiniApps } from "./session-mini-apps.ts"
import { SessionTerminals } from "./session-terminals.ts"

type Cause = Extract<HarnessEvent, { type: "working_folder" }>["cause"]

const REASONS = {
  GitError: "git",
  FetchTimedOut: "fetch_timed_out",
  NoDefaultBranch: "no_default_branch",
} as const

type CreateFailure = WorktreeCreationError | WorkspaceFolderFailed

const moveTo = (
  session: Session,
  folder: { path: string; inWorktree: boolean; branch: string | null },
  cause: Cause,
  worktreesIgnored: boolean,
) =>
  Effect.gen(function* () {
    yield* (yield* SessionStore).setWorkingFolder(
      session.id,
      folder.path,
      folder.branch,
      folder.inWorktree,
    )
    yield* (yield* SessionTerminals).closeOutside(session.id, folder.path)
    yield* (yield* SessionMiniApps).stopEditsOutside(session.id, folder.path)
    yield* (yield* SessionRuns).record(session, {
      type: "working_folder",
      ...folder,
      cause,
      worktreesIgnored,
      raw: null,
    })
  })

const projectFolder = (session: Session, folder: string) =>
  Effect.gen(function* () {
    const folders = (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []
    if (folders.includes(folder)) return folder
    return yield* new WorktreeNotCreated({ sessionId: session.id, reason: "not_a_project_folder" })
  })

type NewWorktree = Omit<Extract<WorkingFolderChoice, { kind: "new_worktree" }>, "kind">

const startCommitsOf = (fromSessionId: string | undefined) =>
  Effect.gen(function* () {
    if (fromSessionId === undefined) return new Map<string, string>()
    const from = yield* (yield* SessionStore).findById(fromSessionId)
    if (from === null)
      return yield* new GitError({ message: `The session ${fromSessionId} no longer exists.` })
    return yield* lastCommitsOf(from)
  })

// On a workspace, `folder` makes a worktree of that project folder alone.
export const moveToNewWorktree = (
  session: Session,
  cause: Cause,
  { folder, fromSessionId }: NewWorktree = {},
) =>
  Effect.gen(function* () {
    const workspace = isWorkspaceFile(session.projectPath)
    const repository =
      workspace && folder !== undefined ? yield* projectFolder(session, folder) : null
    const store = yield* SessionStore
    const feed = yield* SessionFeed
    const runs = yield* SessionRuns
    const setStatus = (status: Session["status"]) =>
      DateTime.now.pipe(
        Effect.flatMap((at) => store.setStatus(session.id, status, at)),
        Effect.andThen(feed.publish(session.id)),
      )

    yield* setStatus("preparing_worktree")
    const create = Effect.gen(function* () {
      const commits = yield* startCommitsOf(fromSessionId)
      if (workspace && repository === null) {
        const made = yield* createWorkspaceWorkingFolder(session.projectPath, session.id, commits)
        return { ...made, worktreesIgnored: true }
      }
      const repo = repository ?? session.projectPath
      return yield* createWorktree(repo, session.id, commits.get(repo))
    })
    const created = yield* create.pipe(
      Effect.mapError((failure: CreateFailure) =>
        failure._tag === "WorkspaceFolderFailed" ? failure : { error: failure, folder: undefined },
      ),
      Effect.tapError(({ error, folder }) =>
        // Git's own output goes to the transcript, like a harness error.
        (error._tag === "GitError"
          ? runs.record(session, {
              type: "error",
              message: folder === undefined ? error.message : `${folder}: ${error.message}`,
              raw: null,
            })
          : Effect.void
        ).pipe(Effect.andThen(setStatus("failed"))),
      ),
      Effect.mapError(
        ({ error, folder }) =>
          new WorktreeNotCreated({
            sessionId: session.id,
            reason: REASONS[error._tag],
            folder,
            ...(error._tag === "GitError" && { gitMessage: error.message }),
          }),
      ),
    )
    yield* moveTo(
      session,
      { path: created.path, inWorktree: true, branch: created.branch },
      cause,
      created.worktreesIgnored,
    )
  })

export const moveToExistingWorktree = (session: Session, path: string, cause: Cause) =>
  Effect.gen(function* () {
    let worktree = (yield* listWorktreesOrNone(session.projectPath)).find((w) => w.path === path)
    if (!worktree && isWorkspaceFile(session.projectPath)) {
      const git = yield* Git
      for (const folder of (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []) {
        if ((yield* git.gitDir(folder)) === null) continue
        worktree ??= (yield* listCheckoutWorktreesOrNone(folder)).find((w) => w.path === path)
      }
    }
    if (!worktree) {
      return yield* new WorktreeNotCreated({ sessionId: session.id, reason: "not_a_worktree" })
    }
    // ivin created no folder here, so there is no untracked folder to warn about.
    yield* moveTo(
      session,
      { path: worktree.path, branch: worktree.branch, inWorktree: true },
      cause,
      true,
    )
  })

export const moveToWorkspaceStart = (session: Session) =>
  Effect.gen(function* () {
    const git = yield* Git
    const folders = (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []
    // A project folder picked before the first message is kept.
    if (folders.includes(session.workingFolder)) {
      const branch = yield* git.currentBranch(session.workingFolder)
      return yield* (yield* SessionStore).setWorkingFolder(
        session.id,
        session.workingFolder,
        branch,
        false,
      )
    }
    for (const folder of folders) {
      if ((yield* git.gitDir(folder)) !== null) return yield* moveToNewWorktree(session, "creation")
    }
    const start = checkoutStart(folders)
    if (start !== null) {
      yield* (yield* SessionStore).setWorkingFolder(session.id, start.cwd, null, false)
      yield* (yield* SessionTerminals).closeOutside(session.id, start.cwd)
      yield* (yield* SessionMiniApps).stopEditsOutside(session.id, start.cwd)
    }
  })

// On a workspace, `folder` is one of its project folders; the first one without it.
export const moveToCheckout = (session: Session, cause: Cause, folder?: string) =>
  Effect.gen(function* () {
    let path = session.projectPath
    if (isWorkspaceFile(session.projectPath)) {
      const folders = (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []
      path =
        folder !== undefined
          ? yield* projectFolder(session, folder)
          : (checkoutStart(folders)?.cwd ?? path)
    }
    const branch = yield* (yield* Git).currentBranch(path)
    yield* moveTo(session, { path, inWorktree: false, branch }, cause, true)
  })

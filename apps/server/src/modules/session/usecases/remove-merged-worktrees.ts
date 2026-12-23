import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { isWorkspaceFile, workspaceName } from "../../project/rules/workspace-file.ts"
import { WorkingFolderRoot } from "../../project/usecases/working-folder-root.ts"
import { isDefaultBranch } from "../../worktree/rules/default-branch.ts"
import {
  isUneditedAgentsFile,
  type WorkingFolder,
  type WorkingFolderWorktree,
  WORKING_FOLDER_AGENTS_FILE,
  workspaceFolderPath,
} from "../../worktree/rules/workspace-folder.ts"
import {
  isInUse,
  isRemovable,
  isRemovalCutShort,
  removalCandidates,
  workingFolderState,
  type WorktreeState,
} from "../../worktree/rules/worktree-removal.ts"
import { isGeneratedBranchOf } from "../../worktree/rules/worktree-branch.ts"
import { Git } from "../../worktree/usecases/git.ts"
import {
  listWorktreesOrNone,
  workspaceWorkingFolders,
} from "../../worktree/usecases/list-worktrees.ts"
import { lockReasonOf } from "../../worktree/usecases/lock-reason.ts"
import { newWorktreeBase } from "../../worktree/usecases/new-worktree-base.ts"
import { OpenTerminals } from "../../worktree/usecases/open-terminals.ts"
import { OriginFetch } from "../../worktree/usecases/origin-fetch.ts"
import { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
import { checkWorkingFolders, markWorkingFolderLost } from "./check-working-folder.ts"
import { forgetFolder } from "./forget-folder.ts"
import { sessionActivities } from "./session-activities.ts"
import { sessionProjectFolder } from "./session-project-folder.ts"

// `afterTabsClosed` judges the project folders of the sessions whose tabs just closed, and fetches
// origin anew so that a pull request merged a moment ago counts; `everySession` is the background check.
export type CleanupScope =
  | { readonly kind: "afterTabsClosed" }
  | { readonly kind: "everySession"; readonly fetchReuseMs: number }

const fetchOrigin = (repository: string, scope: CleanupScope) =>
  Effect.gen(function* () {
    const reuseMs = scope.kind === "everySession" ? scope.fetchReuseMs : 0
    yield* (yield* OriginFetch)
      .fetch(repository, { reuseMs, afterFailure: "retry" })
      .pipe(Effect.catch((error) => Effect.logWarning(`could not fetch ${repository}`, error)))
  })

const terminalOpenIn = (path: string) =>
  Effect.flatMap(OpenTerminals, (terminals) => terminals.isOpenIn(path))

const sessionUses = (
  projectPath: string,
  closedSessionIds: readonly string[],
  deletedSessions: readonly Session[],
) =>
  Effect.gen(function* () {
    const closed = new Set(closedSessionIds)
    // Another project's session, a workspace's one included, may work in this project's worktrees:
    // it keeps them while in use, but is never judged here.
    return (yield* sessionActivities(deletedSessions)).map(
      ({ session, tabOpen, agentRunning }) => ({
        ...session,
        inWorktree: session.inWorktree && session.projectPath === projectPath,
        tabJustClosed: closed.has(session.id),
        inUse: agentRunning || tabOpen || session.status === "preparing_worktree",
      }),
    )
  })

// A child session's worktree started from its parent's last commit has no commit of its own while
// the parent's branch holds its HEAD, even with the parent's work not merged.
const mergeStateOf = (
  worktree: Pick<WorkingFolderWorktree, "path" | "branch">,
  target: string,
  workingFolder: string,
  sessions: readonly Session[],
) =>
  Effect.gen(function* () {
    const git = yield* Git
    const state = yield* git.isMergedInto(worktree.path, target)
    if (state.merged) return state
    for (const { id, parentSessionId } of sessions) {
      // Only the worktree ivin made for the child: it may also work in its parent's, or in another one.
      if (parentSessionId === null || !isGeneratedBranchOf(worktree.branch, id)) continue
      const parent = sessions.find((session) => session.id === parentSessionId)
      const branch = parent?.branch ?? null
      if (branch === null || parent?.workingFolder === workingFolder) continue
      const inParent = yield* git
        .isMergedInto(worktree.path, `refs/heads/${branch}`)
        .pipe(Effect.orElseSucceed(() => null))
      if (inParent?.merged === true && !inParent.hasCommits) return inParent
    }
    return state
  })

// The worktree is already gone: a branch git keeps is only logged.
const deleteMergedBranch = (worktree: WorkingFolderWorktree, target: string, tip: string | null) =>
  Effect.gen(function* () {
    if (worktree.branch === null || tip === null || isDefaultBranch(worktree.branch, target)) return
    yield* (yield* Git)
      .deleteBranch(worktree.repository, worktree.branch, tip)
      .pipe(
        Effect.catch((error) =>
          Effect.logWarning(`could not delete the branch ${worktree.branch}`, error),
        ),
      )
  })

// Run once the closed sessions' agents have stopped: a running agent keeps its worktree.
// `deletedSessions` are gone from the store, yet their worktrees count as just closed.
export const removeMergedWorktrees = (
  projectPath: string,
  closedSessionIds: readonly string[],
  deletedSessions: readonly Session[] = [],
  scope: CleanupScope = { kind: "afterTabsClosed" },
) =>
  Effect.gen(function* () {
    const { worktrees } = yield* (yield* CurrentSettings).get
    if (!worktrees.removeOnTabClose) return
    const uses = sessionUses(projectPath, closedSessionIds, deletedSessions)
    const sessions = isWorkspaceFile(projectPath)
      ? yield* removeMergedWorkspaceWorktrees(projectPath, uses, scope)
      : yield* removeMergedCheckoutWorktrees(projectPath, uses, `${projectPath}/.worktrees`, scope)
    if (sessions === null) return
    const deleted = new Set(deletedSessions.map((session) => session.id))
    yield* checkWorkingFolders(
      projectPath,
      sessions.filter((session) => session.projectPath === projectPath && !deleted.has(session.id)),
    )
  })

type SessionUses = ReturnType<typeof sessionUses>

const removeMergedCheckoutWorktrees = (
  projectPath: string,
  uses: SessionUses,
  sweptFolder: string | null,
  scope: CleanupScope,
) =>
  Effect.gen(function* () {
    const git = yield* Git
    // A folder that is no longer a git repository has nothing to remove.
    const hasOrigin = yield* git
      .hasRemote(projectPath, "origin")
      .pipe(
        Effect.catch((error) =>
          Effect.logDebug(`could not list the remotes of ${projectPath}`, error).pipe(
            Effect.as(false),
          ),
        ),
      )
    if (!hasOrigin) return null
    yield* fetchOrigin(projectPath, scope)
    const target = yield* newWorktreeBase(projectPath)
    if (target === null) return null

    const sessions = yield* uses
    const worktrees = yield* listWorktreesOrNone(projectPath)
    const candidates = removalCandidates(projectPath, worktrees, sessions, sweptFolder)

    yield* Effect.forEach(candidates, ({ path, origin }) =>
      Effect.gen(function* () {
        if (yield* terminalOpenIn(path)) return
        // Read before the branch is judged, so a commit made since keeps the branch.
        const tip = yield* git.headCommit(path)
        const clean = yield* git.isClean(path)
        const branch = worktrees.find((w) => w.path === path)?.branch ?? null
        const state = {
          clean,
          ...(yield* mergeStateOf({ path, branch }, target, path, sessions)),
        }
        if (!isRemovable(origin, state)) return
        // A tab may have reopened, an agent started or a terminal opened while git answered.
        if (isInUse(path, yield* uses) || (yield* terminalOpenIn(path))) return
        yield* git.removeWorktree(projectPath, path)
        yield* forgetFolder(path)
        yield* deleteMergedBranch({ repository: projectPath, path, branch }, target, tip)
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning(`could not clean up the worktree ${path}`, error),
        ),
      ),
    )
    return sessions
  })

// The worktrees of one project folder a closed session was in, then the working folders. The project
// folders are not swept: their `.worktrees/` may hold another project's sessions.
const removeMergedWorkspaceWorktrees = (
  workspace: string,
  uses: SessionUses,
  scope: CleanupScope,
) =>
  Effect.gen(function* () {
    const judged = (yield* uses).filter(
      (s) =>
        s.inWorktree &&
        !s.workingFolderDeleted &&
        (scope.kind === "everySession" ? !s.inUse : s.tabJustClosed),
    )
    const folders = new Set<string>()
    for (const session of judged) {
      const folder = yield* sessionProjectFolder(session)
      if (folder !== null) folders.add(folder)
    }
    for (const folder of folders) yield* removeMergedCheckoutWorktrees(folder, uses, null, scope)
    return yield* removeMergedWorkingFolders(workspace, uses, scope)
  })

const holdsOnlyWhatIvinMade = (folder: WorkingFolder) =>
  Effect.gen(function* () {
    const files = yield* WorkingFolders
    const names = new Set(folder.worktrees.map((w) => w.path.slice(folder.path.length + 1)))
    names.add(WORKING_FOLDER_AGENTS_FILE)
    if ((yield* files.entries(folder.path)).some((name) => !names.has(name))) return false
    const agentsFile = yield* files.read(`${folder.path}/${WORKING_FOLDER_AGENTS_FILE}`)
    return agentsFile === null || isUneditedAgentsFile(agentsFile, folder)
  })

// Asked before the sessions are marked: git would refuse at every check.
const gitWouldRefuse = (folder: WorkingFolder) =>
  Effect.gen(function* () {
    const git = yield* Git
    if ((yield* lockReasonOf(folder.worktrees)) !== null) return true
    for (const { path } of folder.worktrees)
      if (yield* git.hasInitializedSubmodules(path)) return true
    return false
  })

// What a removal cut short leaves once its worktrees are gone: no `git worktree list` names it.
const removeEmptyWorkingFolders = (workspaceFolder: string, uses: SessionUses) =>
  Effect.gen(function* () {
    const files = yield* WorkingFolders
    for (const name of yield* files.entries(workspaceFolder)) {
      const path = `${workspaceFolder}/${name}`
      if ((yield* files.entries(path)).length > 0) continue
      if (isInUse(path, yield* uses) || (yield* terminalOpenIn(path))) continue
      yield* files.removeIfEmpty(path).pipe(
        Effect.flatMap((removed) => (removed ? forgetFolder(path) : Effect.void)),
        Effect.catch((error) =>
          Effect.logWarning(`could not remove the empty folder ${path}`, error),
        ),
      )
    }
  })

// A working folder goes only once each of its worktrees could go, and it holds nothing else.
const removeMergedWorkingFolders = (workspace: string, uses: SessionUses, scope: CleanupScope) =>
  Effect.gen(function* () {
    const git = yield* Git
    const files = yield* WorkingFolders
    const folders = yield* workspaceWorkingFolders(workspace).pipe(
      Effect.catch((error) =>
        Effect.logWarning(`could not list the working folders of ${workspace}`, error).pipe(
          Effect.as([]),
        ),
      ),
    )
    const repositories = new Set(
      folders.flatMap((folder) => folder.worktrees.map((w) => w.repository)),
    )
    // Without a target, a repository's worktrees cannot be judged merged.
    const targets = new Map<string, string | null>()
    for (const repository of repositories) {
      if (!(yield* git.hasRemote(repository, "origin").pipe(Effect.orElseSucceed(() => false)))) {
        targets.set(repository, null)
        continue
      }
      yield* fetchOrigin(repository, scope)
      targets.set(
        repository,
        yield* newWorktreeBase(repository).pipe(Effect.orElseSucceed(() => null)),
      )
    }

    const workspaceFolder = workspaceFolderPath(
      (yield* WorkingFolderRoot).path,
      workspaceName(workspace),
    )
    const sessions = yield* uses
    const candidates = removalCandidates(
      workspace,
      folders.map((folder) => ({
        path: folder.path,
        branch: folder.branch,
      })),
      sessions,
      workspaceFolder,
    )

    yield* Effect.forEach(candidates, ({ path, origin }) =>
      Effect.gen(function* () {
        if (yield* terminalOpenIn(path)) return
        const folder = folders.find((f) => f.path === path)!
        const states: WorktreeState[] = []
        const tips = new Map<string, string | null>()
        for (const worktree of folder.worktrees) {
          const target = targets.get(worktree.repository)
          if (!target) return
          tips.set(worktree.path, yield* git.headCommit(worktree.path))
          const clean = yield* git.isClean(worktree.path)
          states.push({ clean, ...(yield* mergeStateOf(worktree, target, path, sessions)) })
        }
        const judgedAs = isRemovalCutShort(path, sessions) ? "closedSession" : origin
        if (!isRemovable(judgedAs, workingFolderState(states))) return
        if (yield* gitWouldRefuse(folder)) return
        if (!(yield* holdsOnlyWhatIvinMade(folder))) return
        if (isInUse(path, yield* uses) || (yield* terminalOpenIn(path))) return
        yield* markWorkingFolderLost(path)
        // Read again right before it is deleted: an edit made meanwhile is on no branch.
        if (!(yield* holdsOnlyWhatIvinMade(folder))) return
        yield* files.remove(`${path}/${WORKING_FOLDER_AGENTS_FILE}`)
        for (const worktree of folder.worktrees) {
          yield* git.removeWorktree(worktree.repository, worktree.path)
          yield* deleteMergedBranch(
            worktree,
            targets.get(worktree.repository)!,
            tips.get(worktree.path) ?? null,
          )
        }
        // A file added meanwhile is not lost.
        yield* files.removeIfEmpty(path)
        yield* forgetFolder(path)
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning(`could not clean up the working folder ${path}`, error),
        ),
      ),
    )
    yield* removeEmptyWorkingFolders(workspaceFolder, uses)
    // Read again: a session marked above may have moved to another folder since.
    return yield* uses
  })

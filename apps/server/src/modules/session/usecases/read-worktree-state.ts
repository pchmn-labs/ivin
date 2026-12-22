import {
  type Annotation,
  IssueAnnotationData,
  PrAnnotationData,
  roleOf,
} from "@ivin/contracts/annotation"
import type { WorktreeState } from "@ivin/contracts/worktree"
import { DateTime, Effect, Option, Schema } from "effect"
import { AnnotationStore } from "../../annotation/usecases/annotation-store.ts"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { isDefaultBranch } from "../../worktree/rules/default-branch.ts"
import {
  WORKING_FOLDER_AGENTS_FILE,
  type WorkingFolder,
  type WorkingFolderWorktree,
} from "../../worktree/rules/workspace-folder.ts"
import { holdsAnother } from "../../worktree/rules/worktree-deletion.ts"
import { isInside, isRemovable, workingFolderState } from "../../worktree/rules/worktree-removal.ts"
import { worktreeUse } from "../../worktree/rules/worktree-use.ts"
import { Git } from "../../worktree/usecases/git.ts"
import {
  linkedWorktreesOf,
  workspaceWorkingFolders,
} from "../../worktree/usecases/list-worktrees.ts"
import { newWorktreeBase } from "../../worktree/usecases/new-worktree-base.ts"
import { OpenTerminals } from "../../worktree/usecases/open-terminals.ts"
import { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
import type { SessionActivity } from "./session-activities.ts"

// What the user deletes as one: a worktree, or a workspace's working folder with all of its own.
export interface DeletableFolder extends WorkingFolder {
  readonly ofWorkspace: boolean
  readonly holdsWorktree: boolean
}

export const deletableFolders = (projectPath: string) =>
  Effect.gen(function* () {
    if (isWorkspaceFile(projectPath))
      return (yield* workspaceWorkingFolders(projectPath)).map((folder): DeletableFolder => ({
        ...folder,
        ofWorkspace: true,
        holdsWorktree: false,
      }))
    const worktrees = yield* linkedWorktreesOf(projectPath)
    const paths = worktrees.map(({ path }) => path)
    return worktrees.map(({ path, branch }): DeletableFolder => ({
      path,
      branch,
      worktrees: [{ repository: projectPath, path, branch }],
      ofWorkspace: false,
      holdsWorktree: holdsAnother(path, paths),
    }))
  })

// The branch each repository's new worktrees start from; null without an origin.
export const basesOf = (repositories: Iterable<string>) =>
  Effect.gen(function* () {
    const bases = new Map<string, string | null>()
    for (const repository of new Set(repositories)) {
      const base = yield* newWorktreeBase(repository).pipe(Effect.orElseSucceed(() => null))
      bases.set(repository, base === "HEAD" ? null : base)
    }
    return bases
  })

const readWorktree = (worktree: WorkingFolderWorktree, base: string | null) =>
  Effect.gen(function* () {
    const git = yield* Git
    const { path, branch } = worktree
    // Read first, so a commit made since keeps the branch from being deleted.
    const tip = yield* git.headCommit(path)
    const files = (yield* git.statusOf(path)).map((entry) => entry.path)
    const unmerged = { merged: false, hasCommits: true }
    const { merged, hasCommits } =
      base === null
        ? unmerged
        : yield* git.isMergedInto(path, base).pipe(
            // Such as a history git writes too much about: it can then only be deleted by hand.
            Effect.catch((error) =>
              Effect.logWarning(`could not tell whether ${path} is merged`, error).pipe(
                Effect.as(unmerged),
              ),
            ),
          )
    const branchStays = branch !== null && isDefaultBranch(branch, base)
    return {
      worktree,
      base,
      tip,
      merged,
      hasCommits,
      uncommittedFiles: files.length,
      lostCommits: merged || branchStays ? 0 : yield* git.commitsOnNoOtherBranch(path, branch),
      commitsNotInBase: base === null ? null : (yield* git.divergence(path, "HEAD", base)).ahead,
      changedAt: yield* (yield* WorkingFolders).lastChangeAt(path, files),
      committedAt: yield* git.lastCommitAt(path),
    }
  })

export type WorktreeRead = Effect.Success<ReturnType<typeof readWorktree>>

const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0)

const linksOf = <A extends { readonly url: string; readonly relation: string }>(
  annotations: readonly Annotation[],
  decode: (data: unknown) => Option.Option<A>,
) => {
  const byUrl = new Map<string, A>()
  for (const { data } of annotations) {
    const link = Option.getOrNull(decode(data))
    // Oldest first: the newest says the current state, when it says one.
    if (link !== null) byUrl.set(link.url, { ...byUrl.get(link.url), ...link })
  }
  const links = [...byUrl.values()]
  const isSubject = (link: A) => roleOf(link) === "subject"
  return [...links.filter(isSubject), ...links.filter((link) => !isSubject(link))]
}

const decodePr = Schema.decodeUnknownOption(PrAnnotationData)
const decodeIssue = Schema.decodeUnknownOption(IssueAnnotationData)

const isWorking = ({ session }: SessionActivity) =>
  session.status !== "idle" && session.status !== "failed"

const lastEventAt = ({ session }: SessionActivity) => DateTime.toEpochMillis(session.lastActivityAt)

const sessionsIn = (path: string, activities: readonly SessionActivity[]) =>
  activities
    .filter(({ session }) => !session.workingFolderDeleted && isInside(session.workingFolder, path))
    .map((activity) => ({ ...activity, working: isWorking(activity) }))

export const useOf = (path: string, activities: readonly SessionActivity[]) =>
  Effect.gen(function* () {
    const terminalOpen = yield* (yield* OpenTerminals).isOpenIn(path)
    return worktreeUse(sessionsIn(path, activities), terminalOpen)
  })

export const readWorktreeState = (
  folder: DeletableFolder,
  bases: ReadonlyMap<string, string | null>,
  activities: readonly SessionActivity[],
) =>
  Effect.gen(function* () {
    const { path, branch, worktrees } = folder
    const files = yield* WorkingFolders
    const reads = yield* Effect.forEach(worktrees, (worktree) =>
      readWorktree(worktree, bases.get(worktree.repository) ?? null),
    )
    const outside = folder.ofWorkspace
      ? yield* files.filesOutside(
          path,
          new Set([
            WORKING_FOLDER_AGENTS_FILE,
            ...worktrees.map((w) => w.path.slice(path.length + 1)),
          ]),
        )
      : []
    const sessions = sessionsIn(path, activities).toSorted(
      (a, b) =>
        Number(b.working || b.tabOpen) - Number(a.working || a.tabOpen) ||
        lastEventAt(b) - lastEventAt(a),
    )
    const store = yield* AnnotationStore
    const annotationsOf = (kind: "pr" | "issue") =>
      Effect.forEach(sessions, ({ session }) =>
        store.list({ _tag: "session", sessionId: session.id }, kind),
      ).pipe(Effect.map((lists) => lists.flat()))

    const use = yield* useOf(path, activities)
    const uncommittedFiles = sum(reads.map((read) => read.uncommittedFiles)) + outside.length
    const judged = workingFolderState(
      reads.map((read) => ({ ...read, clean: read.uncommittedFiles === 0 })),
    )
    const detached = worktrees.some((worktree) => worktree.branch === null)
    const sharedBase = reads.every((read) => read.base === reads[0]?.base)
    const notInBase = reads.map((read) => read.commitsNotInBase)
    const times = [
      ...sessions.map(lastEventAt),
      ...reads.flatMap((read) => [read.changedAt, read.committedAt]),
      yield* files.lastChangeAt(path, outside),
    ].filter((time) => time !== null)

    const state: WorktreeState = {
      path,
      branch,
      ...(folder.ofWorkspace && {
        repositories: worktrees.map((w) => ({
          name: w.path.slice(w.path.lastIndexOf("/") + 1),
          branch: w.branch,
        })),
      }),
      detached,
      use,
      canGo:
        use === null &&
        !detached &&
        !folder.holdsWorktree &&
        isRemovable(sessions.length > 0 ? "closedSession" : "sweep", {
          ...judged,
          clean: uncommittedFiles === 0,
        }),
      loss: { uncommittedFiles, commits: sum(reads.map((read) => read.lostCommits)) },
      base: sharedBase ? (reads[0]?.base ?? null) : null,
      commitsNotInBase: notInBase.includes(null) ? null : sum(notInBase.map((n) => n ?? 0)),
      hasCommits: judged.hasCommits,
      merged: judged.merged,
      holdsWorktree: folder.holdsWorktree,
      sessions: sessions.map(({ session, tabOpen, working }) => ({
        id: session.id,
        title: session.title,
        tabOpen,
        working,
      })),
      lastActivityAt: times.length === 0 ? null : DateTime.makeUnsafe(Math.max(...times)),
      pullRequests: linksOf(yield* annotationsOf("pr"), decodePr),
      issues: linksOf(yield* annotationsOf("issue"), decodeIssue),
    }
    return { state, reads }
  })

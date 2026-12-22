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
import { type SessionActivity, sessionActivities } from "./session-activities.ts"

// What the user deletes as one: a worktree, or a workspace's working folder with all of its own.
export interface DeletableFolder extends WorkingFolder {
  readonly realPath: string
  readonly ofWorkspace: boolean
  readonly holdsWorktree: boolean
}

const realPathOf = (path: string) =>
  Effect.gen(function* () {
    return (yield* (yield* WorkingFolders).realFolder(path)) ?? path
  })

// A project opened through a symlink works in the same folder under another path.
export interface PlacedActivity extends SessionActivity {
  readonly realFolder: string
}

export const placedActivities = () =>
  Effect.gen(function* () {
    const activities = (yield* sessionActivities()).filter(
      ({ session }) => !session.workingFolderDeleted,
    )
    const paths = [...new Set(activities.map(({ session }) => session.workingFolder))]
    const realPaths = new Map(
      yield* Effect.forEach(
        paths,
        (path) => realPathOf(path).pipe(Effect.map((real) => [path, real] as const)),
        { concurrency: 16 },
      ),
    )
    return activities.map((activity): PlacedActivity => ({
      ...activity,
      realFolder: realPaths.get(activity.session.workingFolder)!,
    }))
  })

export const deletableFolders = (projectPath: string) =>
  Effect.gen(function* () {
    if (isWorkspaceFile(projectPath))
      return yield* Effect.forEach(yield* workspaceWorkingFolders(projectPath), (folder) =>
        realPathOf(folder.path).pipe(
          Effect.map((realPath): DeletableFolder => ({
            ...folder,
            realPath,
            ofWorkspace: true,
            holdsWorktree: false,
          })),
        ),
      )
    const worktrees = yield* linkedWorktreesOf(projectPath)
    const paths = worktrees.map(({ path }) => path)
    const realProject = yield* realPathOf(projectPath)
    const folders = yield* Effect.forEach(worktrees, ({ path, branch }) =>
      realPathOf(path).pipe(
        Effect.map((realPath): DeletableFolder => ({
          path,
          realPath,
          branch,
          worktrees: [{ repository: projectPath, path, branch }],
          ofWorkspace: false,
          holdsWorktree: holdsAnother(path, paths),
        })),
      ),
    )
    // The project may be a folder inside one of its repository's worktrees.
    return folders.filter(({ realPath }) => !isInside(realProject, realPath))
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

const latestOf = (times: readonly (number | null)[]) =>
  times.reduce<number | null>(
    (latest, time) => (time !== null && time > (latest ?? 0) ? time : latest),
    null,
  )

const readWorktree = (worktree: WorkingFolderWorktree, base: string | null) =>
  Effect.gen(function* () {
    const git = yield* Git
    const { path, branch } = worktree
    // Read first, so a commit made since keeps the branch from being deleted.
    const tip = yield* git.headCommit(path)
    const status = yield* git.statusOf(path)
    const times = yield* (yield* WorkingFolders).changeTimes(
      path,
      status.map((entry) => entry.path),
    )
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
      version: [branch, tip, status, times],
      holdsSubmodules: yield* git.holdsSubmodules(path),
      uncommittedFiles: status.length,
      lostCommits: merged || branchStays ? 0 : yield* git.commitsOnNoOtherBranch(path, branch),
      commitsNotInBase: base === null ? null : (yield* git.divergence(path, "HEAD", base)).ahead,
      changedAt: latestOf(times),
      committedAt: yield* git.lastCommitAt(path),
    }
  })

export type WorktreeRead = Effect.Success<ReturnType<typeof readWorktree>>

const digest = (value: unknown) =>
  Effect.promise(async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(value))
    return Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex")
  })

const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0)

const linksOf = <A extends { readonly url: string; readonly relation: string }>(
  annotations: readonly Annotation[],
  decode: (data: unknown) => Option.Option<A>,
) => {
  const found = annotations.flatMap(({ data, updatedAt }) => {
    const link = Option.getOrNull(decode(data))
    return link === null ? [] : [{ link, at: DateTime.toEpochMillis(updatedAt) }]
  })
  const byUrl = new Map<string, A>()
  // The latest says the current state, when it says one.
  for (const { link } of found.toSorted((a, b) => a.at - b.at))
    byUrl.set(link.url, { ...byUrl.get(link.url), ...link })
  const links = [...new Set(found.map(({ link }) => link.url))].map((url) => byUrl.get(url)!)
  const isSubject = (link: A) => roleOf(link) === "subject"
  return [...links.filter(isSubject), ...links.filter((link) => !isSubject(link))]
}

const decodePr = Schema.decodeUnknownOption(PrAnnotationData)
const decodeIssue = Schema.decodeUnknownOption(IssueAnnotationData)

const isWorking = ({ session }: SessionActivity) =>
  session.status !== "idle" && session.status !== "failed"

const lastEventAt = ({ session }: SessionActivity) => DateTime.toEpochMillis(session.lastActivityAt)

const sessionsIn = ({ realPath }: DeletableFolder, activities: readonly PlacedActivity[]) =>
  activities
    .filter(({ realFolder }) => isInside(realFolder, realPath))
    .map((activity) => ({ ...activity, working: isWorking(activity) }))

export const useOf = (folder: DeletableFolder, activities: readonly PlacedActivity[]) =>
  Effect.gen(function* () {
    const terminals = yield* OpenTerminals
    const sessions = sessionsIn(folder, activities)
    // A terminal opens in its session's folder, under the path that session has.
    const paths = new Set([folder.path, ...sessions.map(({ session }) => session.workingFolder)])
    const open = yield* Effect.forEach(paths, (path) => terminals.isOpenIn(path))
    return worktreeUse(sessions, open.includes(true))
  })

export const readWorktreeState = (
  folder: DeletableFolder,
  bases: ReadonlyMap<string, string | null>,
  activities: readonly PlacedActivity[],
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
    const outsideTimes = yield* files.changeTimes(path, outside)
    const holdsSubmodules = reads.some((read) => read.holdsSubmodules)
    const sessions = sessionsIn(folder, activities).toSorted(
      (a, b) =>
        Number(b.working || b.tabOpen) - Number(a.working || a.tabOpen) ||
        lastEventAt(b) - lastEventAt(a),
    )
    const store = yield* AnnotationStore
    const annotationsOf = (kind: "pr" | "issue") =>
      Effect.forEach(sessions, ({ session }) =>
        store.list({ _tag: "session", sessionId: session.id }, kind),
      ).pipe(Effect.map((lists) => lists.flat()))

    const use = yield* useOf(folder, activities)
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
      latestOf(outsideTimes),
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
        !holdsSubmodules &&
        isRemovable(sessions.length > 0 ? "closedSession" : "sweep", {
          ...judged,
          clean: uncommittedFiles === 0,
        }),
      loss: { uncommittedFiles, commits: sum(reads.map((read) => read.lostCommits)) },
      version: yield* digest([reads.map((read) => read.version), outside, outsideTimes]),
      base: sharedBase ? (reads[0]?.base ?? null) : null,
      commitsNotInBase: notInBase.includes(null) ? null : sum(notInBase.map((n) => n ?? 0)),
      hasCommits: judged.hasCommits,
      merged: judged.merged,
      holdsWorktree: folder.holdsWorktree,
      holdsSubmodules,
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
    return { state, reads, sessions: sessions.map(({ session }) => session) }
  })

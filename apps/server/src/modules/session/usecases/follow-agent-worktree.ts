import type { Session } from "@ivin/contracts/session"
import type { HarnessEvent, HarnessOutput } from "@ivin/contracts/transcript"
import type { Worktree } from "@ivin/contracts/worktree"
import type { ToolActivity, ToolOutcome, ToolUse } from "@ivin/harness"
import { Effect } from "effect"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { listCheckoutWorktreesOrNone } from "../../worktree/usecases/list-worktrees.ts"
import {
  folderAfterRemoval,
  canMoveFolder,
  folderAfterTool,
  folderMovedTo,
  needsWorktreeList,
} from "../rules/agent-worktree.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionStore } from "./session-store.ts"
import { SessionMiniApps } from "./session-mini-apps.ts"
import { SessionTerminals } from "./session-terminals.ts"

export const followAgentWorktree = (
  session: Session,
  record: (event: HarnessEvent) => Effect.Effect<void>,
  toolActivity: (call: ToolUse, result: ToolOutcome) => ToolActivity,
) =>
  Effect.gen(function* () {
    // A workspace has no checkout whose worktrees git could list.
    if (isWorkspaceFile(session.projectPath)) {
      return { turnStarted: Effect.void, observe: (_output: HarnessOutput) => Effect.void }
    }
    const git = yield* Git
    const store = yield* SessionStore
    const feed = yield* SessionFeed
    const terminals = yield* SessionTerminals
    const known = new Set<string>()
    const created = new Set<string>()
    const calls = new Map<string, ToolUse>()
    // Folder adopted during the run → the folder the session goes back to when it is removed.
    const returnTo = new Map<string, string>()
    let worktrees: readonly Worktree[] = []

    const refreshWorktrees = listCheckoutWorktreesOrNone(session.projectPath).pipe(
      Effect.provideService(Git, git),
      Effect.tap((listed) => Effect.sync(() => void (worktrees = listed))),
    )

    const turnStarted = refreshWorktrees.pipe(
      Effect.tap((listed) => Effect.sync(() => listed.forEach((w) => known.add(w.path)))),
      Effect.asVoid,
    )

    const moveTo = (path: string) =>
      Effect.gen(function* () {
        const inWorktree = path !== session.projectPath
        const branch = inWorktree
          ? (worktrees.find((w) => w.path === path)?.branch ?? null)
          : yield* git.currentBranch(path)
        created.delete(path)
        yield* store.setWorkingFolder(session.id, path, branch)
        yield* terminals.closeOutside(session.id, path)
        yield* (yield* SessionMiniApps).stopEditsOutside(session.id, path)
        yield* record({
          type: "working_folder",
          path,
          inWorktree,
          branch,
          cause: "adoption",
          // The warning is for the worktrees ivin creates under .worktrees/.
          worktreesIgnored: true,
          raw: null,
        })
      })

    // From the checkout, a shell command can also adopt a worktree made in an earlier run, unless
    // another session works in it: a command that merely names it is not proof it is the agent's.
    const candidates = (
      activity: ToolActivity,
      workingFolder: string,
      listed: ReadonlySet<string>,
      taken: ReadonlySet<string>,
    ) =>
      [
        ...(workingFolder === session.projectPath && activity.type === "shell" ? listed : created),
      ].filter((path) => path !== session.projectPath && listed.has(path) && !taken.has(path))

    // A checkout in place changes the branch of every session working in that folder.
    const followBranch = Effect.gen(function* () {
      const current = yield* store.findById(session.id)
      if (!current) return
      const branch = yield* git.currentBranch(current.workingFolder)
      if (branch === null || branch === current.branch) return
      for (const other of yield* store.listByProject(session.projectPath)) {
        if (other.workingFolder !== current.workingFolder) continue
        yield* store.setWorkingFolder(other.id, other.workingFolder, branch, other.inWorktree)
        yield* feed.publish(other.id)
      }
    })

    const followFolder = (activity: ToolActivity) =>
      Effect.gen(function* () {
        if (!canMoveFolder(activity, { created: created.size, adopted: returnTo.size })) return
        const appeared: string[] = []
        if (needsWorktreeList(activity)) {
          for (const worktree of yield* refreshWorktrees) {
            if (!known.has(worktree.path)) {
              created.add(worktree.path)
              appeared.push(worktree.path)
            }
            known.add(worktree.path)
          }
        }
        const current = yield* store.findById(session.id)
        if (!current) return
        const listed = new Set(worktrees.map((w) => w.path))
        const taken = new Set(
          (yield* store.listByProject(session.projectPath))
            .filter((other) => other.id !== session.id)
            .map((other) => other.workingFolder),
        )
        const from = current.workingFolder
        const movedTo = folderMovedTo({
          workingFolder: from,
          projectPath: session.projectPath,
          listed,
          appeared,
        })
        if (movedTo) {
          const previous = returnTo.get(from)
          returnTo.delete(from)
          if (previous) returnTo.set(movedTo, previous)
          return yield* moveTo(movedTo)
        }
        const back = folderAfterRemoval({
          workingFolder: from,
          projectPath: session.projectPath,
          listed,
          returnTo,
        })
        if (back) {
          returnTo.delete(from)
          return yield* moveTo(back)
        }
        const target = folderAfterTool({
          activity,
          workingFolder: from,
          folders: [session.projectPath, ...listed],
          adoptable: candidates(activity, from, listed, taken),
        })
        if (!target) return
        // `session` is the run's start: its folder stays marked as deleted when removed.
        if (target !== session.workingFolder && !returnTo.has(target)) returnTo.set(target, from)
        yield* moveTo(target)
      })

    const observe = (output: HarnessOutput) =>
      Effect.gen(function* () {
        if (output.type === "tool_call") {
          calls.set(output.toolCallId, { name: output.name, input: output.input })
          return
        }
        if (output.type !== "tool_result") return
        const call = calls.get(output.toolCallId)
        calls.delete(output.toolCallId)
        if (!call || output.isError) return
        const activity = toolActivity(call, output)
        yield* followFolder(activity)
        if (activity.type === "shell") yield* followBranch
      })

    return { turnStarted, observe }
  })

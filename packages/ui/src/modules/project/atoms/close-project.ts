import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { forgetSessionAtom } from "../../session/atoms/forget-session.ts"
import { dropSessionsOfAtom, sessionsOf } from "../../session/atoms/list-sessions.ts"
import { dropTabsOfAtom, tabsOf } from "../../tab/atoms/list-tabs.ts"
import { approvalWaitsOf } from "../../transcript/atoms/approval-waits.ts"
import { branchesOf } from "../../worktree/atoms/list-branches.ts"
import { newWorktreeBaseOf, worktreesOf } from "../../worktree/atoms/list-worktrees.ts"
import { checkoutStatusOf } from "../../worktree/atoms/checkout-status.ts"
import { projectsAtom } from "./list-projects.ts"

export const closeProjectAtom = serverRuntime.fn<string>()(
  Effect.fnUntraced(function* (path) {
    const client = yield* rpcClient(ProjectRpcs)
    const sessionIds = yield* Atom.get(sessionsOf(path).ids)
    const open = yield* client["project.close"]({ path })
    yield* projectsAtom.set(open)
    yield* tabsOf(path).set({
      projectPath: path,
      tabs: [],
      groups: [],
      selectedSessionId: null,
      selectedPage: null,
    })
    // Lets React unmount the project's views first: their cleanup would make what is dropped again.
    yield* Effect.sleep(0)
    for (const sessionId of sessionIds)
      yield* Atom.set(forgetSessionAtom, { sessionId, keepDraft: true, keepUnsaved: false })
    yield* Atom.set(dropSessionsOfAtom, path)
    yield* Atom.set(dropTabsOfAtom, path)
    const isProject = (key: string) => key === path
    for (const family of [
      checkoutStatusOf,
      worktreesOf,
      newWorktreeBaseOf,
      branchesOf,
      approvalWaitsOf,
    ])
      family.drop(isProject)
    return open
  }),
)

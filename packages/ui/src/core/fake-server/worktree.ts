import { DateTime, Effect, Stream } from "effect"
import {
  WorktreeGitFailed,
  WorktreeRpcs,
  type Branch,
  type CheckoutStatus,
  type Worktree,
  type WorktreeDeletion,
  type WorktreeState,
  type WorktreeStates,
} from "@ivin/contracts/worktree"

export interface FakeCheckout extends CheckoutStatus {
  dirty: boolean
  // Git's refusal for the next pull while the checkout is dirty; null pulls.
  pullRefusal: string | null
}

export const fakeWorktreeSlice = () => {
  const worktrees: Array<Worktree> = []
  let listingFailure: string | null = null
  const checkout: FakeCheckout = {
    branch: "main",
    defaultBranch: "main",
    defaultBranchInWorktree: false,
    behind: 0,
    dirty: false,
    pullRefusal: null,
  }
  const checkoutStatus = (): CheckoutStatus => ({
    branch: checkout.branch,
    defaultBranch: checkout.defaultBranch,
    defaultBranchInWorktree: checkout.defaultBranchInWorktree,
    behind: checkout.behind,
  })
  const branches: Array<Branch> = []
  let holdFetch: Promise<boolean> | null = null
  const states: Array<WorktreeState> = []
  const keptBy = new Map<string, Extract<WorktreeDeletion, { _tag: "kept" }>>()
  const deletions: Array<{ readonly path: string; readonly loss: WorktreeState["loss"] }> = []
  let onFetch = () => {}
  const fetchOrigin = async () => {
    const fetched = holdFetch === null ? true : await holdFetch
    holdFetch = null
    return fetched
  }
  const statesNow = (fetch: WorktreeStates["fetch"]): WorktreeStates => ({
    worktrees: [...states],
    fetch,
    readAt: DateTime.makeUnsafe(Date.now()),
  })

  const handlers = WorktreeRpcs.of({
    "worktree.list": ({ projectPath }: { projectPath: string }) =>
      listingFailure === null
        ? Effect.sync(() => [...worktrees])
        : Effect.fail(new WorktreeGitFailed({ projectPath, gitMessage: listingFailure })),
    "worktree.newBase": () => Effect.succeed("origin/main"),
    "worktree.checkoutStatus": () => Effect.sync(checkoutStatus),
    "worktree.listBranches": ({ projectPath }: { projectPath: string }) =>
      listingFailure !== null
        ? Stream.fail(new WorktreeGitFailed({ projectPath, gitMessage: listingFailure }))
        : Stream.make({
            branches: branches.filter((b) => !b.remote),
            fetch: "fetching" as const,
          }).pipe(
            Stream.concat(
              Stream.fromEffect(
                Effect.promise(async () => {
                  return (await fetchOrigin())
                    ? { branches: [...branches], fetch: "done" as const }
                    : { branches: branches.filter((b) => !b.remote), fetch: "failed" as const }
                }),
              ),
            ),
          ),
    "worktree.listStates": ({ projectPath }: { projectPath: string }) =>
      listingFailure !== null
        ? Stream.fail(new WorktreeGitFailed({ projectPath, gitMessage: listingFailure }))
        : Stream.sync(() => statesNow("fetching")).pipe(
            Stream.concat(
              Stream.fromEffect(
                Effect.promise(async () => {
                  const fetched = await fetchOrigin()
                  if (fetched) onFetch()
                  return statesNow(fetched ? "done" : "failed")
                }),
              ),
            ),
          ),
    "worktree.delete": ({ worktrees: agreed }) =>
      Stream.fromIterable(agreed).pipe(
        Stream.map(({ path, loss }): WorktreeDeletion => {
          deletions.push({ path, loss })
          const kept = keptBy.get(path)
          keptBy.delete(path)
          const at = states.findIndex((state) => state.path === path)
          if (kept !== undefined) {
            if (kept.worktree !== null) states[at] = kept.worktree
            return kept
          }
          states.splice(at, 1)
          return { _tag: "deleted", path, branchesKept: [], folderLeft: false }
        }),
      ),
  })

  return {
    group: WorktreeRpcs,
    handlers,
    shared: { worktrees, checkout, branches },
    controls: {
      // What `worktree.list` returns, for every project.
      worktrees,
      // The project checkout as `worktree.checkoutStatus` reports it; switching and pulling change it.
      checkout,
      // Makes `worktree.list` and `worktree.listBranches` fail with git's output, until null.
      failListingWith: (gitMessage: string | null) => void (listingFailure = gitMessage),
      // What `worktree.listBranches` returns: the local ones at once, the remote ones once fetched.
      branches,
      // What `worktree.listStates` returns, for every project.
      states,
      // Runs once origin is fetched, before the second list is read.
      onFetchedStates: (change: () => void) => void (onFetch = change),
      // The next deletion of the worktree keeps it.
      keepOnDelete: (kept: Extract<WorktreeDeletion, { _tag: "kept" }>) =>
        void keptBy.set(kept.path, kept),
      // What each deletion was asked for, in order.
      deletions,
      // Makes the next fetch of origin wait until `release` is called, or fail.
      holdNextFetch: () => {
        let settle!: (ok: boolean) => void
        holdFetch = new Promise<boolean>((resolve) => (settle = resolve))
        return { release: () => settle(true), fail: () => settle(false) }
      },
    },
  }
}

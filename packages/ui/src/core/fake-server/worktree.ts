import { Effect, Stream } from "effect"
import {
  CheckoutHasLocalChanges,
  CheckoutRefused,
  GitRefused,
  type Session,
  type LocalChangesChoice,
} from "@ivin/contracts/session"
import { WorktreeGitFailed, type Branch, type CheckoutStatus } from "@ivin/contracts/worktree"
import type { FakeState, RpcHandlers } from "./state.ts"
import type { FakeCheckout } from "./types.ts"

export const makeWorktree = (state: FakeState) => {
  const { sessions, worktrees, saveSession } = state
  let listingFailure: string | null = null
  const checkout: FakeCheckout = {
    branch: "main",
    defaultBranch: "main",
    defaultBranchInWorktree: false,
    behind: 0,
    dirty: false,
    pullRefusal: null,
  }
  const localChangesChoices: Array<LocalChangesChoice | "stash before pull"> = []
  const checkoutStatus = (): CheckoutStatus => ({
    branch: checkout.branch,
    defaultBranch: checkout.defaultBranch,
    defaultBranchInWorktree: checkout.defaultBranchInWorktree,
    behind: checkout.behind,
  })
  const branches: Array<Branch> = []
  let holdFetch: Promise<boolean> | null = null
  let checkoutFailure: string | null = null
  const handlers = {
    "worktree.list": ({ projectPath }: { projectPath: string }) =>
      listingFailure === null
        ? Effect.sync(() => [...worktrees])
        : Effect.fail(new WorktreeGitFailed({ projectPath, gitMessage: listingFailure })),
    "worktree.newBase": () => Effect.succeed("origin/main"),
    "worktree.checkoutStatus": () => Effect.sync(checkoutStatus),
    "session.switchToDefaultBranch": ({ sessionId, localChanges }) =>
      checkout.dirty && !localChanges
        ? Effect.fail(new CheckoutHasLocalChanges({ sessionId }))
        : Effect.sync(() => {
            if (localChanges) localChangesChoices.push(localChanges)
            Object.assign(checkout, { branch: checkout.defaultBranch, behind: 0, dirty: false })
            return saveSession({ ...sessions.get(sessionId)!, branch: checkout.branch })
          }),
    "session.fastForward": ({ sessionId, stash }) =>
      checkout.dirty && checkout.pullRefusal !== null && stash !== true
        ? Effect.fail(
            new GitRefused({
              sessionId,
              message: checkout.pullRefusal,
              blockedByLocalChanges: true,
            }),
          )
        : Effect.sync(() => {
            if (stash === true) localChangesChoices.push("stash before pull")
            Object.assign(checkout, { behind: 0, dirty: stash === true ? false : checkout.dirty })
            return sessions.get(sessionId)!
          }),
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
                  const fetched = holdFetch === null ? true : await holdFetch
                  holdFetch = null
                  return fetched
                    ? { branches: [...branches], fetch: "done" as const }
                    : { branches: branches.filter((b) => !b.remote), fetch: "failed" as const }
                }),
              ),
            ),
          ),
    "session.pickBranch": (input: { sessionId: string; name: string; remote: boolean }) =>
      Effect.suspend((): Effect.Effect<Session, CheckoutRefused> => {
        if (checkoutFailure !== null) {
          return Effect.fail(
            new CheckoutRefused({ sessionId: input.sessionId, gitMessage: checkoutFailure }),
          )
        }
        const session = sessions.get(input.sessionId)!
        const name = input.remote ? input.name.slice("origin/".length) : input.name
        const holder = branches.find((b) => !b.remote && b.name === name)?.worktreePath ?? null
        const workingFolder = holder ?? session.workingFolder
        return Effect.succeed(
          saveSession({
            ...session,
            workingFolder,
            inWorktree: workingFolder !== session.projectPath,
            branch: name,
          }),
        )
      }),
  } satisfies Partial<RpcHandlers>
  return {
    handlers,
    controls: {
      worktrees,
      checkout,
      localChangesChoices,
      failListingWith: (gitMessage: string | null) => void (listingFailure = gitMessage),
      failWorktreeWith: (gitMessage: string | null) => void (state.worktreeFailure = gitMessage),
      branches,
      holdNextFetch: () => {
        let settle!: (ok: boolean) => void
        holdFetch = new Promise<boolean>((resolve) => (settle = resolve))
        return { release: () => settle(true), fail: () => settle(false) }
      },
      failCheckoutWith: (gitMessage: string | null) => void (checkoutFailure = gitMessage),
    },
  }
}

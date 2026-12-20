import { WorktreeRpcs } from "@ivin/contracts/worktree"
import { Effect } from "effect"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const worktreesOf = strongFamily((projectPath: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(WorktreeRpcs)
      return yield* client["worktree.list"]({ projectPath })
    }),
  ),
)

export const newWorktreeBaseOf = strongFamily((projectPath: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(WorktreeRpcs)
      return yield* client["worktree.newBase"]({ projectPath })
    }),
  ),
)

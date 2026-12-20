import { WorktreeRpcs } from "@ivin/contracts/worktree"
import { Effect, Stream } from "effect"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const branchesOf = strongFamily((projectPath: string) =>
  serverRuntime.atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(WorktreeRpcs)
        return client["worktree.listBranches"]({ projectPath })
      }),
    ),
  ),
)

import { WorktreeRpcs } from "@ivin/contracts/worktree"
import { Effect, Stream } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// A new atom per opening of the dialog, which reads the list anew.
export const makeWorktreeStates = (projectPath: string) =>
  serverRuntime.atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(WorktreeRpcs)
        return client["worktree.listStates"]({ projectPath })
      }),
    ),
  )

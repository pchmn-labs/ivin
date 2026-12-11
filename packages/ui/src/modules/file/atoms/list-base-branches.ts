import { Effect } from "effect"
import { strongFamily } from "@ivin/state/strong-family"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const baseBranchesOf = strongFamily((sessionId: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* ServerClient
      return yield* client["file.listBaseBranches"]({ sessionId })
    }),
  ),
)

import { FileRpcs } from "@ivin/contracts/file"
import { Effect } from "effect"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// `repository` is "" for every repository of the working folder.
const family = strongFamily((key: string) => {
  const [sessionId = "", repository = ""] = key.split("\n")
  return serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(FileRpcs)
      return yield* client["file.listBaseBranches"]({
        sessionId,
        ...(repository !== "" && { repository }),
      })
    }),
  )
})

export const baseBranchesOf = (sessionId: string, repository = "") =>
  family(`${sessionId}\n${repository}`)

export const dropBaseBranchesOf = (sessionId: string) =>
  family.drop((key) => key.startsWith(`${sessionId}\n`))

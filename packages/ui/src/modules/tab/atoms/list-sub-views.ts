import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { makeFedState } from "@ivin/state/fed-state"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { noSubViews } from "../rules/sub-views.ts"

const family = strongFamily((key: string) => {
  const sessionId = key.slice(0, key.indexOf("\n"))
  return makeFedState({
    initial: noSubViews(sessionId),
    runtime: serverRuntime,
    load: Effect.gen(function* () {
      const client = yield* rpcClient(TabRpcs)
      return yield* client["tab.listSubViews"]({ sessionId })
    }),
  })
})

export const subViewsOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)

export const dropSubViewsOf = (sessionId: string) =>
  family.drop((key) => key.startsWith(`${sessionId}\n`))

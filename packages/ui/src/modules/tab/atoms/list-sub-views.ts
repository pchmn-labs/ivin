import { TabRpcs, type TabSubViews } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { makeFedState } from "@ivin/state/fed-state"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { noSubViews } from "../rules/sub-views.ts"

const states = makeKeyedValues<TabSubViews | null>(null)

const family = strongFamily((key: string) => {
  const sessionId = key.slice(0, key.indexOf("\n"))
  return makeFedState({
    initial: noSubViews(sessionId),
    runtime: serverRuntime,
    load: Effect.gen(function* () {
      const client = yield* rpcClient(TabRpcs)
      return yield* client["tab.listSubViews"]({ sessionId })
    }),
    state: states.of(key),
  })
})

export const subViewsOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)

export const dropSubViewsOfAtom = Atom.writable(
  () => undefined,
  (ctx, sessionId: string) => {
    const ofSession = (key: string) => key.startsWith(`${sessionId}\n`)
    family.drop(ofSession)
    ctx.set(states.drop, ofSession)
  },
)

import { TabRpcs, type SideColumn } from "@ivin/contracts/tab"
import { makeFedState } from "@ivin/state/fed-state"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { optimistic } from "@ivin/state/optimistic"
import { strongFamily } from "@ivin/state/strong-family"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { noSideColumn } from "../rules/side-column.ts"

const states = makeKeyedValues<SideColumn | null>(null)

const family = strongFamily((key: string) => {
  const sessionId = key.slice(0, key.indexOf("\n"))
  return makeFedState({
    initial: noSideColumn(sessionId),
    runtime: serverRuntime,
    load: Effect.gen(function* () {
      const client = yield* rpcClient(TabRpcs)
      return yield* client["tab.getSideColumn"]({ sessionId })
    }),
    state: states.of(key),
  })
})

export const sideColumnOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)

export const dropSideColumnsOfAtom = Atom.writable(
  () => undefined,
  (ctx, sessionId: string) => {
    const ofSession = (key: string) => key.startsWith(`${sessionId}\n`)
    family.drop(ofSession)
    ctx.set(states.drop, ofSession)
  },
)

export interface SideColumnKey {
  readonly sessionId: string
  readonly workingFolder: string
}

// Shows the change at once, and takes it back when the server's call fails.
export const changeSideColumn = <E, R>(
  { sessionId, workingFolder }: SideColumnKey,
  change: (column: SideColumn) => SideColumn,
  call: Effect.Effect<SideColumn, E, R>,
) =>
  Effect.gen(function* () {
    const state = sideColumnOf(sessionId, workingFolder)
    const before = (yield* state.get) ?? noSideColumn(sessionId)
    return yield* optimistic<SideColumn>({
      apply: state.set(change(before)),
      rollback: state.set(before),
      reconcile: (answer) => state.set(answer),
    })(call)
  })

import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import type { ProjectTabs } from "@ivin/contracts/tab"
import type { Tab as ApiTab } from "@ivin/plugin-api/ui"
import { makeFedState, type FedState } from "@ivin/state/fed-state"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { apiTab } from "../rules/api-tab.ts"
import { closeTabs } from "../rules/close-tabs.ts"

export const tabsOf = strongFamily(
  (
    projectPath: string,
  ): FedState<ProjectTabs> & {
    // `tabKey`s
    readonly closing: Atom.Writable<ReadonlyArray<string>>
    readonly sessionTabs: Atom.Atom<ReadonlyArray<{ sessionId: string; projectPath: string }>>
    readonly apiTabs: Atom.Atom<ReadonlyArray<ApiTab>>
  } => {
    const fed = makeFedState({
      initial: { projectPath, tabs: [], selectedSessionId: null, selectedPage: null },
      runtime: serverRuntime,
      load: Effect.gen(function* () {
        const client = yield* rpcClient(TabRpcs)
        return yield* client["tab.list"]({ projectPath })
      }),
    })
    // Hidden on read, so a server answer that still lists them does not show them again.
    const closing = Atom.make<ReadonlyArray<string>>([]).pipe(Atom.keepAlive)
    const value = Atom.readable((get) => closeTabs(get(fed.value), new Set(get(closing))))
    const sessionTabs = Atom.readable((get) =>
      get(value).tabs.flatMap((tab) =>
        tab.kind === "session" ? [{ sessionId: tab.sessionId, projectPath: tab.projectPath }] : [],
      ),
    )
    const apiTabs = Atom.readable((get) => get(value).tabs.map(apiTab))
    return { ...fed, value, closing, sessionTabs, apiTabs }
  },
)

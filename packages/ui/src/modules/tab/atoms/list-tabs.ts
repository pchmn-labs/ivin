import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import type { ProjectTabs } from "@ivin/contracts/tab"
import type { Tab as ApiTab, TabGroup as ApiTabGroup } from "@ivin/plugin-api/ui"
import { makeFedState, type FedState } from "@ivin/state/fed-state"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { apiTab, apiTabGroups } from "../rules/api-tab.ts"
import { closeTabs } from "../rules/close-tabs.ts"

const states = makeKeyedValues<ProjectTabs | null>(null)
const closings = makeKeyedValues<ReadonlyArray<string>>([])

export const tabsOf = strongFamily(
  (
    projectPath: string,
  ): FedState<ProjectTabs> & {
    // `tabKey`s
    readonly closing: Atom.Writable<ReadonlyArray<string>>
    readonly sessionTabs: Atom.Atom<ReadonlyArray<{ sessionId: string; projectPath: string }>>
    readonly apiTabs: Atom.Atom<ReadonlyArray<ApiTab>>
    readonly apiGroups: Atom.Atom<ReadonlyArray<ApiTabGroup>>
  } => {
    const fed = makeFedState({
      initial: { projectPath, tabs: [], groups: [], selectedSessionId: null, selectedPage: null },
      runtime: serverRuntime,
      load: Effect.gen(function* () {
        const client = yield* rpcClient(TabRpcs)
        return yield* client["tab.list"]({ projectPath })
      }),
      state: states.of(projectPath),
    })
    // Hidden on read, so a server answer that still lists them does not show them again.
    const closing = closings.of(projectPath)
    const value = Atom.readable((get) => closeTabs(get(fed.value), new Set(get(closing))))
    const sessionTabs = Atom.readable((get) =>
      get(value).tabs.flatMap((tab) =>
        tab.kind === "session" ? [{ sessionId: tab.sessionId, projectPath: tab.projectPath }] : [],
      ),
    )
    const apiTabs = Atom.readable((get) => get(value).tabs.map(apiTab))
    const apiGroups = Atom.readable((get) => apiTabGroups(get(value)))
    return { ...fed, value, closing, sessionTabs, apiTabs, apiGroups }
  },
)

export const dropTabsOfAtom = Atom.writable(
  () => undefined,
  (ctx, projectPath: string) => {
    const ofProject = (key: string) => key === projectPath
    tabsOf.drop(ofProject)
    ctx.set(states.drop, ofProject)
    ctx.set(closings.drop, ofProject)
  },
)

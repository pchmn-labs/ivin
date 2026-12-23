import { TabRpcs, type ProjectTabs } from "@ivin/contracts/tab"
import {
  putInGroup,
  withGroupChanged,
  withoutGroup,
  type GroupedKeys,
  type TabGroupChange,
} from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { groupedKeysOf, withGroupedKeys } from "../rules/grouped-bar.ts"
import { tabsOf } from "./list-tabs.ts"

// Shows `next` at once, then the bar the server answers with; on a failure, the bar it still has.
const changingBar =
  (projectPath: string, next: (bar: GroupedKeys) => GroupedKeys) =>
  <E, R>(run: Effect.Effect<ProjectTabs, E, R>) =>
    Effect.gen(function* () {
      const client = yield* rpcClient(TabRpcs)
      const state = tabsOf(projectPath)
      const before = yield* state.get
      if (before !== null) yield* state.set(withGroupedKeys(before, next(groupedKeysOf(before))))
      return yield* run.pipe(
        Effect.tap(state.set),
        Effect.onError(() =>
          client["tab.list"]({ projectPath }).pipe(Effect.flatMap(state.set), Effect.ignore),
        ),
      )
    })

// Answers with the group created, or null when its tabs closed meanwhile.
export const createGroupAtom = serverRuntime
  .fn<{ readonly projectPath: string; readonly keys: ReadonlyArray<string> }>()(
    Effect.fnUntraced(function* ({ projectPath, keys }) {
      const client = yield* rpcClient(TabRpcs)
      const bar = yield* client["tab.createGroup"]({ projectPath, keys, name: "New group" })
      yield* tabsOf(projectPath).set(bar)
      return bar.groups.find((group) => keys.some((key) => group.keys.includes(key))) ?? null
    }),
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)

export const setTabGroupAtom = serverRuntime
  .fn<{
    readonly projectPath: string
    readonly keys: ReadonlyArray<string>
    readonly groupId: string | null
    readonly order?: ReadonlyArray<string>
  }>()(
    Effect.fnUntraced(function* ({ projectPath, keys, groupId, order }) {
      const client = yield* rpcClient(TabRpcs)
      return yield* changingBar(projectPath, (bar) => putInGroup(bar, keys, groupId, order))(
        client["tab.setGroup"]({ projectPath, keys, groupId, order }),
      )
    }),
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)

export const changeGroupAtom = serverRuntime
  .fn<{ readonly projectPath: string; readonly groupId: string } & TabGroupChange>()(
    Effect.fnUntraced(function* ({ projectPath, groupId, ...change }) {
      const client = yield* rpcClient(TabRpcs)
      return yield* changingBar(projectPath, (bar) => withGroupChanged(bar, groupId, change))(
        client["tab.changeGroup"]({ projectPath, groupId, ...change }),
      )
    }),
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)

export const ungroupAtom = serverRuntime
  .fn<{ readonly projectPath: string; readonly groupId: string }>()(
    Effect.fnUntraced(function* ({ projectPath, groupId }) {
      const client = yield* rpcClient(TabRpcs)
      return yield* changingBar(projectPath, (bar) => withoutGroup(bar, groupId))(
        client["tab.ungroup"]({ projectPath, groupId }),
      )
    }),
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)

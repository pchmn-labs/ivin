import type { SessionTab, SubView, Tab } from "@ivin/contracts/tab"
import { Context, type Effect } from "effect"
import type { TabRef } from "../rules/tab-refs.ts"

export interface StoredSubView {
  readonly subView: SubView
  readonly workingFolder: string
  readonly selected: boolean
}

export interface TabLayout {
  readonly fullWidth: boolean
  readonly sessionTabSelected: boolean
}

export class TabStore extends Context.Service<
  TabStore,
  {
    readonly find: (sessionId: string) => Effect.Effect<SessionTab | null>
    readonly listByProject: (projectPath: string) => Effect.Effect<readonly Tab[]>
    readonly sessionIds: Effect.Effect<readonly string[]>
    readonly selectedOf: (projectPath: string) => Effect.Effect<TabRef | null>
    readonly append: (tab: Tab) => Effect.Effect<void>
    readonly remove: (sessionId: string) => Effect.Effect<void>
    readonly removePage: (projectPath: string, page: SubView) => Effect.Effect<void>
    readonly removeByProject: (projectPath: string) => Effect.Effect<void>
    // `keys` are `tabKey`s, the project's tabs in their new order.
    readonly setOrder: (projectPath: string, keys: readonly string[]) => Effect.Effect<void>
    readonly select: (projectPath: string, tab: TabRef | null) => Effect.Effect<void>
    // Drops the `page` tabs of these views from every project, and the selection of a dropped one.
    readonly removePagesOfViews: (views: readonly string[]) => Effect.Effect<void>
    readonly subViewsOf: (sessionId: string) => Effect.Effect<readonly StoredSubView[]>
    readonly appendSubView: (
      sessionId: string,
      subView: SubView,
      workingFolder: string,
    ) => Effect.Effect<void>
    readonly removeSubView: (sessionId: string, subView: SubView) => Effect.Effect<void>
    // `keys` are `subViewKey`s, the session's sub-views in their new order.
    readonly setSubViewOrder: (sessionId: string, keys: readonly string[]) => Effect.Effect<void>
    readonly selectSubView: (sessionId: string, subView: SubView | null) => Effect.Effect<void>
    readonly layoutOf: (sessionId: string) => Effect.Effect<TabLayout>
    readonly setLayout: (sessionId: string, layout: TabLayout) => Effect.Effect<void>
    readonly removeSubViewsOfViews: (views: readonly string[]) => Effect.Effect<void>
    readonly removeSubViewsOutside: (
      sessionId: string,
      workingFolder: string,
    ) => Effect.Effect<void>
  }
>()("ivin/server/TabStore") {}

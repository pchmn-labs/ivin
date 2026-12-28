import type { SessionTab, SideColumn, SubView, Tab } from "@ivin/contracts/tab"
import type { GroupedKeys } from "@ivin/contracts/tab-groups"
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
    readonly barOf: (projectPath: string) => Effect.Effect<GroupedKeys>
    // `bar` names every tab of the project; a group it leaves out is deleted.
    readonly setBar: (projectPath: string, bar: GroupedKeys) => Effect.Effect<void>
    // The group the session's tab was in when it closed; null once that group is gone.
    readonly closedGroupOf: (sessionId: string) => Effect.Effect<string | null>
    // Whether the user took the session's tab out of a group since it was last in one.
    readonly isUngrouped: (sessionId: string) => Effect.Effect<boolean>
    readonly markUngrouped: (sessionIds: readonly string[]) => Effect.Effect<void>
    readonly select: (projectPath: string, tab: TabRef | null) => Effect.Effect<void>
    // Drops the `page` tabs of these views from every project, and the selection of a dropped one.
    readonly removePagesOfViews: (views: readonly string[]) => Effect.Effect<void>
    readonly subViewsOf: (sessionId: string) => Effect.Effect<readonly StoredSubView[]>
    readonly appendSubView: (
      sessionId: string,
      subView: SubView,
      workingFolder: string,
    ) => Effect.Effect<void>
    // Or the equal view of the side column.
    readonly removeSubView: (sessionId: string, subView: SubView) => Effect.Effect<void>
    // `keys` are `subViewKey`s, the session's sub-views in their new order.
    readonly setSubViewOrder: (sessionId: string, keys: readonly string[]) => Effect.Effect<void>
    readonly selectSubView: (sessionId: string, subView: SubView | null) => Effect.Effect<void>
    readonly layoutOf: (sessionId: string) => Effect.Effect<TabLayout>
    readonly setLayout: (sessionId: string, layout: TabLayout) => Effect.Effect<void>
    readonly sideViewsOf: (sessionId: string) => Effect.Effect<SideColumn["views"]>
    readonly appendSideView: (
      sessionId: string,
      view: SubView,
      workingFolder: string,
    ) => Effect.Effect<void>
    readonly foldSideView: (
      sessionId: string,
      view: SubView,
      folded: boolean,
    ) => Effect.Effect<void>
    readonly isSideColumnHidden: (sessionId: string) => Effect.Effect<boolean>
    readonly setSideColumnHidden: (sessionId: string, hidden: boolean) => Effect.Effect<void>
    // This one and `removeSubViewsOutside` cover the side column's views too.
    readonly removeSubViewsOfViews: (views: readonly string[]) => Effect.Effect<void>
    readonly removeSubViewsOutside: (
      sessionId: string,
      workingFolder: string,
    ) => Effect.Effect<void>
  }
>()("ivin/server/TabStore") {}

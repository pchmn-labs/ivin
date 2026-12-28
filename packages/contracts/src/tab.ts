import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { ProjectNotOpen } from "./project.ts"
import { SessionNotFound } from "./session.ts"
import { TabGroup, TabGroupColor } from "./tab-groups.ts"

export const ViewParams = Schema.Record(Schema.String, Schema.Json)
export type ViewParams = typeof ViewParams.Type

// An open view: `view` is "<plugin id>/<view name>", `params` a JSON object.
export const SubView = Schema.Struct({
  view: Schema.String,
  params: ViewParams,
})
export type SubView = typeof SubView.Type

// The session id names a session's tab; a `page` tab is named by its view in its project.
export const SessionTab = Schema.Struct({
  kind: Schema.Literal("session"),
  sessionId: Schema.String,
  projectPath: Schema.String,
})
export type SessionTab = typeof SessionTab.Type

export const PageTab = Schema.Struct({
  kind: Schema.Literal("page"),
  page: SubView,
  projectPath: Schema.String,
})
export type PageTab = typeof PageTab.Type

export const Tab = Schema.Union([SessionTab, PageTab])
export type Tab = typeof Tab.Type

// At most one of `selectedSessionId` and `selectedPage` is set.
export const ProjectTabs = Schema.Struct({
  projectPath: Schema.String,
  tabs: Schema.Array(Tab),
  // In the bar's order.
  groups: Schema.Array(TabGroup),
  selectedSessionId: Schema.NullOr(Schema.String),
  selectedPage: Schema.NullOr(SubView),
})
export type ProjectTabs = typeof ProjectTabs.Type

// Keys sorted at every level, so equal params give equal text.
export const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (typeof value === "object" && value !== null) {
    return `{${Object.keys(value)
      .toSorted()
      .map(
        (key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`,
      )
      .join(",")}}`
  }
  return JSON.stringify(value)
}

export const subViewKey = (subView: SubView) => `${subView.view}\n${canonicalJson(subView.params)}`

export const sameSubView = (a: SubView, b: SubView) => subViewKey(a) === subViewKey(b)

// Never a session id, which has no line break.
export const pageTabKey = (page: SubView) => `page\n${subViewKey(page)}`

// One text per tab of a project's bar, for ordering and closing them.
export const tabKey = (tab: Tab) => (tab.kind === "session" ? tab.sessionId : pageTabKey(tab.page))

// In the row's order; `selected` is null only when there are none.
// `sessionTabSelected` is only true in full width.
export const TabSubViews = Schema.Struct({
  sessionId: Schema.String,
  subViews: Schema.Array(SubView),
  selected: Schema.NullOr(SubView),
  fullWidth: Schema.Boolean,
  sessionTabSelected: Schema.Boolean,
})
export type TabSubViews = typeof TabSubViews.Type

// A session's side column, its views from top to bottom. `hidden` is the user's choice, kept while it holds no view.
export const SideColumn = Schema.Struct({
  sessionId: Schema.String,
  views: Schema.Array(Schema.Struct({ view: SubView, folded: Schema.Boolean })),
  hidden: Schema.Boolean,
})
export type SideColumn = typeof SideColumn.Type

export const PushedSubViews = Schema.Struct({
  workingFolder: Schema.String,
  subViews: TabSubViews,
  sideColumn: SideColumn,
})
export type PushedSubViews = typeof PushedSubViews.Type

export const TabRpcs = RpcGroup.make(
  // Selects the session's tab, creating it at the end of its project's bar, or right after the tab whose `tabKey` is `after`.
  // A tab created joins `groupId`, else the group it was in when it closed.
  Rpc.make("tab.open", {
    payload: {
      sessionId: Schema.String,
      after: Schema.optional(Schema.String),
      groupId: Schema.optional(Schema.String),
    },
    success: ProjectTabs,
    error: Schema.Union([SessionNotFound, ProjectNotOpen]),
  }),
  Rpc.make("tab.close", {
    payload: { sessionId: Schema.String },
    success: ProjectTabs,
    error: SessionNotFound,
  }),
  // `keys` are `tabKey`s; tabs missing from them keep their relative order after the named ones.
  Rpc.make("tab.reorder", {
    payload: { projectPath: Schema.String, keys: Schema.Array(Schema.String) },
    success: ProjectTabs,
  }),
  // A group or a tab that is gone changes nothing: the four calls on groups answer with the bar as it is.
  Rpc.make("tab.createGroup", {
    payload: { projectPath: Schema.String, keys: Schema.Array(Schema.String), name: Schema.String },
    success: ProjectTabs,
  }),
  // `null` takes the tabs out of their groups. `order`, the bar's new order, says where a dragged tab lands.
  Rpc.make("tab.setGroup", {
    payload: {
      projectPath: Schema.String,
      keys: Schema.Array(Schema.String),
      groupId: Schema.NullOr(Schema.String),
      order: Schema.optional(Schema.Array(Schema.String)),
    },
    success: ProjectTabs,
  }),
  Rpc.make("tab.changeGroup", {
    payload: {
      projectPath: Schema.String,
      groupId: Schema.String,
      name: Schema.optional(Schema.String),
      color: Schema.optional(TabGroupColor),
      folded: Schema.optional(Schema.Boolean),
    },
    success: ProjectTabs,
  }),
  Rpc.make("tab.ungroup", {
    payload: { projectPath: Schema.String, groupId: Schema.String },
    success: ProjectTabs,
  }),
  // Selects the project's tab of the `page` view, creating it at the end of the bar.
  Rpc.make("tab.openPage", {
    payload: { projectPath: Schema.String, page: SubView },
    success: ProjectTabs,
    error: ProjectNotOpen,
  }),
  Rpc.make("tab.closePage", {
    payload: { projectPath: Schema.String, page: SubView },
    success: ProjectTabs,
  }),
  Rpc.make("tab.list", { payload: { projectPath: Schema.String }, success: ProjectTabs }),
  // A project's tabs each time a plugin or a mini-app opens one there, for the window to show.
  Rpc.make("tab.watchPushed", { success: ProjectTabs, stream: true }),
  // A session's sub-views and side column each time a plugin opens a view there, for the window to show.
  Rpc.make("tab.watchPushedSubViews", { success: PushedSubViews, stream: true }),
  // Those opened in another working folder than the session's are closed first.
  Rpc.make("tab.listSubViews", {
    payload: { sessionId: Schema.String },
    success: TabSubViews,
    error: SessionNotFound,
  }),
  // Selects the sub-view, adding it at the end if the tab does not show it yet.
  Rpc.make("tab.openSubView", {
    payload: { sessionId: Schema.String, subView: SubView },
    success: TabSubViews,
    error: SessionNotFound,
  }),
  // Closing the selected sub-view selects its neighbour, as closing a tab does.
  Rpc.make("tab.closeSubView", {
    payload: { sessionId: Schema.String, subView: SubView },
    success: TabSubViews,
    error: SessionNotFound,
  }),
  // `keys` are `subViewKey`s; sub-views missing from them keep their relative order after the named ones.
  Rpc.make("tab.reorderSubViews", {
    payload: { sessionId: Schema.String, keys: Schema.Array(Schema.String) },
    success: TabSubViews,
    error: SessionNotFound,
  }),
  Rpc.make("tab.setFullWidth", {
    payload: { sessionId: Schema.String, fullWidth: Schema.Boolean },
    success: TabSubViews,
    error: SessionNotFound,
  }),
  Rpc.make("tab.selectSessionTab", {
    payload: { sessionId: Schema.String },
    success: TabSubViews,
    error: SessionNotFound,
  }),
  Rpc.make("tab.getSideColumn", {
    payload: { sessionId: Schema.String },
    success: SideColumn,
    error: SessionNotFound,
  }),
  // Shows the column with the view unfolded, adding it at the end if the column does not hold it yet.
  // An equal sub-view moves to the column, as `tab.openSubView` takes an equal view out of it.
  Rpc.make("tab.openSideView", {
    payload: { sessionId: Schema.String, view: SubView },
    success: SideColumn,
    error: SessionNotFound,
  }),
  Rpc.make("tab.closeSideView", {
    payload: { sessionId: Schema.String, view: SubView },
    success: SideColumn,
    error: SessionNotFound,
  }),
  Rpc.make("tab.foldSideView", {
    payload: { sessionId: Schema.String, view: SubView, folded: Schema.Boolean },
    success: SideColumn,
    error: SessionNotFound,
  }),
  Rpc.make("tab.hideSideColumn", {
    payload: { sessionId: Schema.String, hidden: Schema.Boolean },
    success: SideColumn,
    error: SessionNotFound,
  }),
)

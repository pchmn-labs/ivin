import { Effect, Stream } from "effect"
import { ProjectNotOpen } from "@ivin/contracts/project"
import { SessionNotFound, type Session } from "@ivin/contracts/session"
import {
  TabRpcs,
  pageTabKey,
  tabKey,
  type ProjectTabs,
  type SideColumn,
  type SubView,
  type Tab,
  type TabSubViews,
} from "@ivin/contracts/tab"
import {
  gatherGroups,
  putInGroup,
  withGroupChanged,
  withNewGroup,
  withoutGroup,
  type GroupedKeys,
  type TabGroup,
} from "@ivin/contracts/tab-groups"
import { reorder } from "../../modules/tab/rules/reorder.ts"
import {
  noSideColumn,
  withSideColumnHidden,
  withSideViewClosed,
  withSideViewFolded,
  withSideViewOpen,
} from "../../modules/tab/rules/side-column.ts"
import {
  noSubViews,
  withFullWidth,
  withSessionTabSelected,
  withSubViewClosed,
  withSubViewOpen,
  withSubViewsReordered,
} from "../../modules/tab/rules/sub-views.ts"

export interface FakeTabOptions {
  readonly sessions?: ReadonlyMap<string, Session>
  readonly saveSession?: (session: Session) => Session
  readonly hasProject?: (path: string) => boolean
  readonly stopAgentOnClose?: () => boolean
}

export const fakeTabSlice = (options: FakeTabOptions = {}) => {
  const sessions = options.sessions ?? new Map<string, Session>()
  const hasProject = options.hasProject ?? (() => true)
  const stopAgentOnClose = options.stopAgentOnClose ?? (() => false)
  let tabs = new Array<Tab>()
  // The selected tab's `tabKey` per project.
  const selectedTab = new Map<string, string | null>()
  let holdReorder: { readonly wait: Promise<boolean> } | null = null
  let holdTabList: Promise<void> | null = null
  const subViews = new Map<string, TabSubViews>()
  const subViewsOf = (sessionId: string): TabSubViews =>
    subViews.get(sessionId) ?? noSubViews(sessionId)

  const sideColumns = new Map<string, SideColumn>()
  const sideColumnOf = (sessionId: string) => sideColumns.get(sessionId) ?? noSideColumn(sessionId)
  const changeSideColumn = (sessionId: string, change: (column: SideColumn) => SideColumn) => {
    const next = change(sideColumnOf(sessionId))
    sideColumns.set(sessionId, next)
    return next
  }

  const tabsOf = (projectPath: string) => tabs.filter((tab) => tab.projectPath === projectPath)
  const groupsOf = new Map<string, ReadonlyArray<TabGroup>>()
  let nextGroup = 1
  const barOf = (projectPath: string): GroupedKeys =>
    gatherGroups({
      keys: tabsOf(projectPath).map(tabKey),
      groups: groupsOf.get(projectPath) ?? [],
    })
  const setBar = (projectPath: string, { keys, groups }: GroupedKeys) => {
    const byKey = new Map(tabsOf(projectPath).map((tab) => [tabKey(tab), tab]))
    tabs = [
      ...tabs.filter((tab) => tab.projectPath !== projectPath),
      ...keys.flatMap((key) => byKey.get(key) ?? []),
    ]
    groupsOf.set(projectPath, groups)
    return projectTabs(projectPath)
  }
  const projectTabs = (projectPath: string): ProjectTabs => {
    const bar = tabsOf(projectPath)
    const selected = bar.find((tab) => tabKey(tab) === selectedTab.get(projectPath))
    return {
      projectPath,
      tabs: bar,
      groups: barOf(projectPath).groups,
      selectedSessionId: selected?.kind === "session" ? selected.sessionId : null,
      selectedPage: selected?.kind === "page" ? selected.page : null,
    }
  }
  const removeTabOf = (projectPath: string, key: string) => {
    const index = tabsOf(projectPath).findIndex((tab) => tabKey(tab) === key)
    tabs = tabs.filter((tab) => !(tab.projectPath === projectPath && tabKey(tab) === key))
    if (index >= 0 && selectedTab.get(projectPath) === key) {
      const rest = tabsOf(projectPath)
      const next = rest[index] ?? rest[index - 1]
      selectedTab.set(projectPath, next === undefined ? null : tabKey(next))
    }
    return index >= 0
  }
  const removeTab = (session: Pick<Session, "projectPath" | "id">) =>
    removeTabOf(session.projectPath, session.id)
  const projectOr = <A>(path: string, run: () => A) =>
    Effect.suspend(() =>
      hasProject(path) ? Effect.succeed(run()) : Effect.fail(new ProjectNotOpen({ path })),
    )
  const withSession = <A>(sessionId: string, run: () => A) =>
    Effect.suspend(() =>
      sessions.has(sessionId)
        ? Effect.succeed(run())
        : Effect.fail(new SessionNotFound({ sessionId })),
    )

  const handlers = TabRpcs.of({
    "tab.watchPushed": () => Stream.never,
    "tab.watchPushedSubViews": () => Stream.never,
    "tab.list": ({ projectPath }: { projectPath: string }) =>
      Effect.promise(async () => {
        await holdTabList
        return projectTabs(projectPath)
      }),
    "tab.open": ({
      sessionId,
      after,
      groupId,
    }: {
      sessionId: string
      after?: string | undefined
      groupId?: string | undefined
    }) =>
      Effect.suspend((): Effect.Effect<ProjectTabs, SessionNotFound | ProjectNotOpen> => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        return projectOr(session.projectPath, () => {
          if (!tabs.some((tab) => tabKey(tab) === sessionId)) {
            const at = tabs.findIndex((tab) => tabKey(tab) === after)
            const tab: Tab = { kind: "session", sessionId, projectPath: session.projectPath }
            if (at < 0) tabs.push(tab)
            else tabs.splice(at + 1, 0, tab)
            const bar = barOf(session.projectPath)
            setBar(
              session.projectPath,
              groupId === undefined ? bar : putInGroup(bar, [sessionId], groupId),
            )
          }
          selectedTab.set(session.projectPath, sessionId)
          return projectTabs(session.projectPath)
        })
      }),
    "tab.close": ({ sessionId }: { sessionId: string }) =>
      Effect.suspend(() => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        if (removeTab(session) && options.saveSession) {
          const stopped =
            stopAgentOnClose() && (session.status === "working" || session.status === "waiting")
          if (stopped) options.saveSession({ ...session, status: "idle" })
          const after = sessions.get(sessionId)!
          if (after.unseen) options.saveSession({ ...after, unseen: false })
        }
        return Effect.succeed(projectTabs(session.projectPath))
      }),
    "tab.openPage": ({ projectPath, page }: { projectPath: string; page: SubView }) =>
      projectOr(projectPath, () => {
        const key = pageTabKey(page)
        if (!tabsOf(projectPath).some((tab) => tabKey(tab) === key)) {
          tabs.push({ kind: "page", page, projectPath })
        }
        selectedTab.set(projectPath, key)
        return projectTabs(projectPath)
      }),
    "tab.closePage": ({ projectPath, page }: { projectPath: string; page: SubView }) =>
      Effect.sync(() => {
        removeTabOf(projectPath, pageTabKey(page))
        return projectTabs(projectPath)
      }),
    "tab.reorder": ({ projectPath, keys }: { projectPath: string; keys: ReadonlyArray<string> }) =>
      Effect.promise(async () => {
        if (holdReorder) {
          const ok = await holdReorder.wait
          holdReorder = null
          if (!ok) throw new Error("reorder failed")
        }
        const bar = barOf(projectPath)
        return setBar(projectPath, gatherGroups({ ...bar, keys: reorder(bar.keys, keys) }))
      }),
    "tab.createGroup": ({ projectPath, keys, name }) =>
      Effect.sync(() =>
        setBar(
          projectPath,
          withNewGroup(barOf(projectPath), keys, { id: `group-${nextGroup++}`, name }),
        ),
      ),
    "tab.setGroup": ({ projectPath, keys, groupId, order }) =>
      Effect.sync(() => setBar(projectPath, putInGroup(barOf(projectPath), keys, groupId, order))),
    "tab.changeGroup": ({ projectPath, groupId, ...change }) =>
      Effect.sync(() => setBar(projectPath, withGroupChanged(barOf(projectPath), groupId, change))),
    "tab.ungroup": ({ projectPath, groupId }) =>
      Effect.sync(() => setBar(projectPath, withoutGroup(barOf(projectPath), groupId))),
    "tab.listSubViews": ({ sessionId }: { sessionId: string }) =>
      withSession(sessionId, () => subViewsOf(sessionId)),
    "tab.openSubView": ({ sessionId, subView }: { sessionId: string; subView: SubView }) =>
      withSession(sessionId, () => {
        changeSideColumn(sessionId, (column) => withSideViewClosed(column, subView))
        const next = withSubViewOpen(subViewsOf(sessionId), subView)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.closeSubView": ({ sessionId, subView }: { sessionId: string; subView: SubView }) =>
      withSession(sessionId, () => {
        const next = withSubViewClosed(subViewsOf(sessionId), subView)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.reorderSubViews": ({
      sessionId,
      keys,
    }: {
      sessionId: string
      keys: ReadonlyArray<string>
    }) =>
      withSession(sessionId, () => {
        const next = withSubViewsReordered(subViewsOf(sessionId), keys)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.setFullWidth": ({ sessionId, fullWidth }: { sessionId: string; fullWidth: boolean }) =>
      withSession(sessionId, () => {
        const next = withFullWidth(subViewsOf(sessionId), fullWidth)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.selectSessionTab": ({ sessionId }: { sessionId: string }) =>
      withSession(sessionId, () => {
        const next = withSessionTabSelected(subViewsOf(sessionId))
        subViews.set(sessionId, next)
        return next
      }),
    "tab.getSideColumn": ({ sessionId }) => withSession(sessionId, () => sideColumnOf(sessionId)),
    "tab.openSideView": ({ sessionId, view }) =>
      withSession(sessionId, () => {
        subViews.set(sessionId, withSubViewClosed(subViewsOf(sessionId), view))
        return changeSideColumn(sessionId, (column) => withSideViewOpen(column, view))
      }),
    "tab.closeSideView": ({ sessionId, view }) =>
      withSession(sessionId, () =>
        changeSideColumn(sessionId, (column) => withSideViewClosed(column, view)),
      ),
    "tab.foldSideView": ({ sessionId, view, folded }) =>
      withSession(sessionId, () =>
        changeSideColumn(sessionId, (column) => withSideViewFolded(column, view, folded)),
      ),
    "tab.hideSideColumn": ({ sessionId, hidden }) =>
      withSession(sessionId, () =>
        changeSideColumn(sessionId, (column) => withSideColumnHidden(column, hidden)),
      ),
  })

  return {
    group: TabRpcs,
    handlers,
    removeTab,
    removeProjectTabs: (projectPath: string) => {
      tabs = tabs.filter((tab) => tab.projectPath !== projectPath)
      selectedTab.delete(projectPath)
    },
    hasOpenTab: (sessionId: string) => tabs.some((tab) => tabKey(tab) === sessionId),
    controls: {
      // Each session's sub-views, as `tab.listSubViews` returns them.
      subViews,
      sideColumns,
      // Makes the next tab.reorder wait until `release` is called, or fail.
      holdNextReorder: () => {
        let settle!: (ok: boolean) => void
        holdReorder = { wait: new Promise<boolean>((resolve) => (settle = resolve)) }
        return { release: () => settle(true), fail: () => settle(false) }
      },
      // Makes the next tab.list wait until `release` is called.
      holdNextTabList: () => {
        let release!: () => void
        holdTabList = new Promise<void>((resolve) => (release = resolve))
        return { release }
      },
      tabGroups: (projectPath: string) => barOf(projectPath).groups,
      groupTabs: (projectPath: string, name: string, keys: ReadonlyArray<string>) => {
        const id = `group-${nextGroup++}`
        setBar(projectPath, withNewGroup(barOf(projectPath), keys, { id, name }))
      },
      tabOrder: (projectPath: string) => tabsOf(projectPath).map(tabKey),
      // Opens a session's tab as the server would.
      openTab: (sessionId: string) => void Effect.runSync(handlers["tab.open"]({ sessionId })),
    },
  }
}

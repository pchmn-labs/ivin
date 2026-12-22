import { Effect, Stream } from "effect"
import { ProjectNotOpen } from "@ivin/contracts/project"
import { SessionNotFound, type Session } from "@ivin/contracts/session"
import {
  TabRpcs,
  pageTabKey,
  tabKey,
  type ProjectTabs,
  type SubView,
  type Tab,
  type TabSubViews,
} from "@ivin/contracts/tab"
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

  const tabsOf = (projectPath: string) => tabs.filter((tab) => tab.projectPath === projectPath)
  const projectTabs = (projectPath: string): ProjectTabs => {
    const bar = tabsOf(projectPath)
    const selected = bar.find((tab) => tabKey(tab) === selectedTab.get(projectPath))
    return {
      projectPath,
      tabs: bar,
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
    "tab.open": ({ sessionId, after }: { sessionId: string; after?: string | undefined }) =>
      Effect.suspend((): Effect.Effect<ProjectTabs, SessionNotFound | ProjectNotOpen> => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        return projectOr(session.projectPath, () => {
          if (!tabs.some((tab) => tabKey(tab) === sessionId)) {
            const at = tabs.findIndex((tab) => tabKey(tab) === after)
            const tab: Tab = { kind: "session", sessionId, projectPath: session.projectPath }
            if (at < 0) tabs.push(tab)
            else tabs.splice(at + 1, 0, tab)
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
        const bar = tabsOf(projectPath)
        const named = keys.flatMap((key) => bar.filter((tab) => tabKey(tab) === key))
        const others = bar.filter((tab) => !keys.includes(tabKey(tab)))
        tabs = [...tabs.filter((tab) => tab.projectPath !== projectPath), ...named, ...others]
        return projectTabs(projectPath)
      }),
    "tab.listSubViews": ({ sessionId }: { sessionId: string }) =>
      withSession(sessionId, () => subViewsOf(sessionId)),
    "tab.openSubView": ({ sessionId, subView }: { sessionId: string; subView: SubView }) =>
      withSession(sessionId, () => {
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
      tabOrder: (projectPath: string) => tabsOf(projectPath).map(tabKey),
      // Opens a session's tab as the server would.
      openTab: (sessionId: string) => void Effect.runSync(handlers["tab.open"]({ sessionId })),
    },
  }
}

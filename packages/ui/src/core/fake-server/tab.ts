import { Effect, Stream } from "effect"
import type { ProjectNotOpen } from "@ivin/contracts/project"
import { SessionNotFound } from "@ivin/contracts/session"
import {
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
import type { FakeState, RpcHandlers } from "./state.ts"

export const makeTab = (state: FakeState) => {
  const {
    sessions,
    selectedTab,
    saveSession,
    removeTab,
    removeTabOf,
    tabsOf,
    projectTabs,
    projectOr,
    withSession,
  } = state
  let holdReorder: { readonly wait: Promise<boolean> } | null = null
  let holdTabList: Promise<void> | null = null
  const subViews = new Map<string, TabSubViews>()
  const subViewsOf = (sessionId: string): TabSubViews =>
    subViews.get(sessionId) ?? noSubViews(sessionId)
  const handlers = {
    "tab.watchPushed": () => Stream.never,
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
          if (!state.tabs.some((tab) => tabKey(tab) === sessionId)) {
            const at = state.tabs.findIndex((tab) => tabKey(tab) === after)
            const tab: Tab = { kind: "session", sessionId, projectPath: session.projectPath }
            if (at < 0) state.tabs.push(tab)
            else state.tabs.splice(at + 1, 0, tab)
          }
          selectedTab.set(session.projectPath, sessionId)
          return projectTabs(session.projectPath)
        })
      }),
    "tab.close": ({ sessionId }: { sessionId: string }) =>
      Effect.suspend(() => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        if (removeTab(session)) {
          const stopped =
            state.userSettings.settings.tabs.stopAgentOnClose &&
            (session.status === "working" || session.status === "waiting")
          if (stopped) saveSession({ ...session, status: "idle" })
          const after = sessions.get(sessionId)!
          if (after.unseen) saveSession({ ...after, unseen: false })
        }
        return Effect.succeed(projectTabs(session.projectPath))
      }),
    "tab.openPage": ({ projectPath, page }: { projectPath: string; page: SubView }) =>
      projectOr(projectPath, () => {
        const key = pageTabKey(page)
        if (!tabsOf(projectPath).some((tab) => tabKey(tab) === key)) {
          state.tabs.push({ kind: "page", page, projectPath })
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
        state.tabs = [
          ...state.tabs.filter((tab) => tab.projectPath !== projectPath),
          ...named,
          ...others,
        ]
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
  } satisfies Partial<RpcHandlers>
  return {
    handlers,
    controls: {
      subViews,
      holdNextReorder: () => {
        let settle!: (ok: boolean) => void
        holdReorder = { wait: new Promise<boolean>((resolve) => (settle = resolve)) }
        return { release: () => settle(true), fail: () => settle(false) }
      },
      holdNextTabList: () => {
        let release!: () => void
        holdTabList = new Promise<void>((resolve) => (release = resolve))
        return { release }
      },
      tabOrder: (projectPath: string) => tabsOf(projectPath).map(tabKey),
    },
  }
}

import { TabRpcs } from "@ivin/contracts/tab"
import { Effect, Layer, Stream } from "effect"
import { ProjectFileLists } from "../../modules/project/usecases/project-file-lists.ts"
import { ProjectTerminals } from "../../modules/project/usecases/project-terminals.ts"
import { SessionFileLists } from "../../modules/session/usecases/session-file-lists.ts"
import { layerSessionRuns } from "../../modules/session/usecases/session-runs.ts"
import { SessionLanguageServers } from "../../modules/session/usecases/session-language-servers.ts"
import { SessionStore } from "../../modules/session/usecases/session-store.ts"
import { SessionTerminals } from "../../modules/session/usecases/session-terminals.ts"
import { layerSqliteTabStore } from "../../modules/tab/adapters/sqlite-tab-store.ts"
import { changeGroup } from "../../modules/tab/usecases/change-group.ts"
import { closePage } from "../../modules/tab/usecases/close-page.ts"
import { closeSideView } from "../../modules/tab/usecases/close-side-view.ts"
import { closeSubView } from "../../modules/tab/usecases/close-sub-view.ts"
import { closeTab } from "../../modules/tab/usecases/close-tab.ts"
import { createGroup } from "../../modules/tab/usecases/create-group.ts"
import { layerUnrestoredSubViewsDropped } from "../../modules/tab/usecases/drop-unrestored-sub-views.ts"
import { foldSideView } from "../../modules/tab/usecases/fold-side-view.ts"
import { getSideColumn } from "../../modules/tab/usecases/get-side-column.ts"
import { hideSideColumn } from "../../modules/tab/usecases/hide-side-column.ts"
import { layerImageCompression } from "../../modules/tab/usecases/image-compression.ts"
import { listSubViews } from "../../modules/tab/usecases/list-sub-views.ts"
import { listTabs } from "../../modules/tab/usecases/list-tabs.ts"
import { openPage } from "../../modules/tab/usecases/open-page.ts"
import { openSideView } from "../../modules/tab/usecases/open-side-view.ts"
import { openSubView } from "../../modules/tab/usecases/open-sub-view.ts"
import { openTab } from "../../modules/tab/usecases/open-tab.ts"
import { layerProjectTabs } from "../../modules/tab/usecases/project-tabs.ts"
import { reorderSubViews } from "../../modules/tab/usecases/reorder-sub-views.ts"
import { reorderTabs } from "../../modules/tab/usecases/reorder-tabs.ts"
import { selectSessionTab } from "../../modules/tab/usecases/select-session-tab.ts"
import { layerSessionTabs } from "../../modules/tab/usecases/session-tabs.ts"
import { layerSessionsWithTab } from "../../modules/tab/usecases/sessions-with-tab.ts"
import { setFullWidth } from "../../modules/tab/usecases/set-full-width.ts"
import { setTabGroup } from "../../modules/tab/usecases/set-tab-group.ts"
import { layerTabPushes, TabPushes } from "../../modules/tab/usecases/tab-pushes.ts"
import { ungroup } from "../../modules/tab/usecases/ungroup.ts"
import { OpenTerminals } from "../../modules/worktree/usecases/open-terminals.ts"
import { logFailures } from "./log-failures.ts"
import { layerPluginDomainServices } from "./plugin.ts"
import { layerSessionCore } from "./session.ts"

export const layerTabAdapters = Layer.mergeAll(layerSqliteTabStore, layerTabPushes)

export const layerTabBase = Layer.mergeAll(layerSessionTabs, layerSessionsWithTab).pipe(
  Layer.provideMerge(layerTabAdapters),
)

export const layerTabAfterSession = Layer.mergeAll(
  layerProjectTabs,
  layerUnrestoredSubViewsDropped,
).pipe(Layer.provideMerge(layerImageCompression))

const layerTabNoopOtherPorts = Layer.mergeAll(
  Layer.succeed(SessionLanguageServers)({ release: () => Effect.void }),
  Layer.succeed(SessionTerminals)({
    closeAll: () => Effect.void,
    closeOutside: () => Effect.void,
  }),
  Layer.succeed(OpenTerminals)({ isOpenIn: () => Effect.succeed(false) }),
  Layer.succeed(ProjectTerminals)({ closeAll: () => Effect.void }),
  Layer.succeed(SessionFileLists)({ forget: () => Effect.void }),
  Layer.succeed(ProjectFileLists)({ forget: () => Effect.void }),
)

// Tab + session stack; terminal and file ports remain open for higher or sibling slices.
export const layerTabCore = (sessionRuns: typeof layerSessionRuns = layerSessionRuns) =>
  layerTabAfterSession.pipe(
    Layer.provideMerge(layerSessionCore(sessionRuns)),
    Layer.provideMerge(layerTabBase),
    Layer.provideMerge(layerPluginDomainServices),
  )

export const layerTabServicesWith = (sessionRuns: typeof layerSessionRuns = layerSessionRuns) =>
  layerTabCore(sessionRuns).pipe(Layer.provideMerge(layerTabNoopOtherPorts))

export const layerTabServices = layerTabServicesWith()

export const tabHandlers = TabRpcs.toLayer(
  logFailures(
    TabRpcs.of({
      "tab.open": ({ sessionId, after, groupId }) => openTab(sessionId, { after, groupId }),
      "tab.close": ({ sessionId }) => closeTab(sessionId),
      "tab.reorder": ({ projectPath, keys }) => reorderTabs(projectPath, keys),
      "tab.createGroup": ({ projectPath, keys, name }) => createGroup(projectPath, keys, name),
      "tab.setGroup": ({ projectPath, keys, groupId, order }) =>
        setTabGroup(projectPath, keys, groupId, order),
      "tab.changeGroup": ({ projectPath, groupId, ...change }) =>
        changeGroup(projectPath, groupId, change),
      "tab.ungroup": ({ projectPath, groupId }) => ungroup(projectPath, groupId),
      "tab.openPage": ({ projectPath, page }) => openPage(projectPath, page),
      "tab.closePage": ({ projectPath, page }) => closePage(projectPath, page),
      "tab.list": ({ projectPath }) => listTabs(projectPath),
      "tab.watchPushed": () =>
        Stream.unwrap(
          Effect.map(TabPushes, (pushes) => pushes.changes.pipe(Stream.mapEffect(listTabs))),
        ),
      "tab.watchPushedSubViews": () =>
        Stream.unwrap(
          Effect.gen(function* () {
            const pushes = yield* TabPushes
            const sessions = yield* SessionStore
            return pushes.subViewChanges.pipe(
              Stream.mapEffect((sessionId) =>
                Effect.gen(function* () {
                  const session = yield* sessions.findById(sessionId)
                  if (session === null) return null
                  return yield* Effect.all({
                    workingFolder: Effect.succeed(session.workingFolder),
                    subViews: listSubViews(sessionId),
                    sideColumn: getSideColumn(sessionId),
                  }).pipe(Effect.catchTag("SessionNotFound", () => Effect.succeed(null)))
                }),
              ),
              Stream.filter((value) => value !== null),
            )
          }),
        ),
      "tab.listSubViews": ({ sessionId }) => listSubViews(sessionId),
      "tab.openSubView": ({ sessionId, subView }) => openSubView(sessionId, subView),
      "tab.closeSubView": ({ sessionId, subView }) => closeSubView(sessionId, subView),
      "tab.reorderSubViews": ({ sessionId, keys }) => reorderSubViews(sessionId, keys),
      "tab.setFullWidth": ({ sessionId, fullWidth }) => setFullWidth(sessionId, fullWidth),
      "tab.selectSessionTab": ({ sessionId }) => selectSessionTab(sessionId),
      "tab.getSideColumn": ({ sessionId }) => getSideColumn(sessionId),
      "tab.openSideView": ({ sessionId, view }) => openSideView(sessionId, view),
      "tab.closeSideView": ({ sessionId, view }) => closeSideView(sessionId, view),
      "tab.foldSideView": ({ sessionId, view, folded }) => foldSideView(sessionId, view, folded),
      "tab.hideSideColumn": ({ sessionId, hidden }) => hideSideColumn(sessionId, hidden),
    }),
  ),
)

import { TabRpcs } from "@ivin/contracts/tab"
import { Effect, Layer, Stream } from "effect"
import { layerSqliteTabStore } from "../../modules/tab/adapters/sqlite-tab-store.ts"
import { closePage } from "../../modules/tab/usecases/close-page.ts"
import { closeSubView } from "../../modules/tab/usecases/close-sub-view.ts"
import { closeTab } from "../../modules/tab/usecases/close-tab.ts"
import { listSubViews } from "../../modules/tab/usecases/list-sub-views.ts"
import { listTabs } from "../../modules/tab/usecases/list-tabs.ts"
import { openPage } from "../../modules/tab/usecases/open-page.ts"
import { openSubView } from "../../modules/tab/usecases/open-sub-view.ts"
import { openTab } from "../../modules/tab/usecases/open-tab.ts"
import { reorderSubViews } from "../../modules/tab/usecases/reorder-sub-views.ts"
import { reorderTabs } from "../../modules/tab/usecases/reorder-tabs.ts"
import { selectSessionTab } from "../../modules/tab/usecases/select-session-tab.ts"
import { setFullWidth } from "../../modules/tab/usecases/set-full-width.ts"
import { layerTabPushes, TabPushes } from "../../modules/tab/usecases/tab-pushes.ts"

export const layerTabAdapters = Layer.mergeAll(layerSqliteTabStore, layerTabPushes)

export const tabHandlers = TabRpcs.of({
  "tab.open": ({ sessionId, after }) => openTab(sessionId, after),
  "tab.close": ({ sessionId }) => closeTab(sessionId),
  "tab.reorder": ({ projectPath, keys }) => reorderTabs(projectPath, keys),
  "tab.openPage": ({ projectPath, page }) => openPage(projectPath, page),
  "tab.closePage": ({ projectPath, page }) => closePage(projectPath, page),
  "tab.list": ({ projectPath }) => listTabs(projectPath),
  "tab.watchPushed": () =>
    Stream.unwrap(
      Effect.map(TabPushes, (pushes) => pushes.changes.pipe(Stream.mapEffect(listTabs))),
    ),
  "tab.listSubViews": ({ sessionId }) => listSubViews(sessionId),
  "tab.openSubView": ({ sessionId, subView }) => openSubView(sessionId, subView),
  "tab.closeSubView": ({ sessionId, subView }) => closeSubView(sessionId, subView),
  "tab.reorderSubViews": ({ sessionId, keys }) => reorderSubViews(sessionId, keys),
  "tab.setFullWidth": ({ sessionId, fullWidth }) => setFullWidth(sessionId, fullWidth),
  "tab.selectSessionTab": ({ sessionId }) => selectSessionTab(sessionId),
})

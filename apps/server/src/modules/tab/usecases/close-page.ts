import { pageTabKey, sameSubView, tabKey, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { selectionAfterRemoval } from "../../../shared/rules/selection-after-removal.ts"
import { listTabs } from "./list-tabs.ts"
import { refOfKey } from "../rules/tab-refs.ts"
import { TabStore } from "./tab-store.ts"

export const closePage = (projectPath: string, page: SubView) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const tabs = yield* store.listByProject(projectPath)
    const selected = yield* store.selectedOf(projectPath)
    yield* store.removePage(projectPath, page)
    if (selected?.kind === "page" && sameSubView(selected.page, page)) {
      const next = selectionAfterRemoval(tabs.map(tabKey), pageTabKey(page))
      yield* store.select(projectPath, refOfKey(tabs, next))
    }
    return yield* listTabs(projectPath)
  })

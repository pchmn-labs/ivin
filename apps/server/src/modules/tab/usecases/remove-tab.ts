import { tabKey } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { selectionAfterRemoval } from "../../../shared/rules/selection-after-removal.ts"
import { refOfKey } from "../rules/tab-refs.ts"
import { publishTabEvent } from "./publish-tab-event.ts"
import { TabStore } from "./tab-store.ts"

// Returns the removed tab, or null when the session had none.
export const removeTab = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const tab = yield* store.find(sessionId)
    if (!tab) return null
    const tabs = yield* store.listByProject(tab.projectPath)
    const selected = yield* store.selectedOf(tab.projectPath)
    yield* store.remove(sessionId)
    yield* publishTabEvent("tab.closed", tab)
    if (selected?.kind === "session" && selected.sessionId === sessionId) {
      const next = selectionAfterRemoval(tabs.map(tabKey), sessionId)
      yield* store.select(tab.projectPath, refOfKey(tabs, next))
    }
    return tab
  })

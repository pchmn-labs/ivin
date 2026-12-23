import { Effect } from "effect"
import { placeChild, type TabFamily } from "../rules/place-child.ts"
import { publishTabEvent } from "./publish-tab-event.ts"
import { TabPushes } from "./tab-pushes.ts"
import { TabStore } from "./tab-store.ts"

// A session tab the user did not open: at the end of the bar without `family`, the selection left as it is.
export const addTab = (sessionId: string, projectPath: string, family?: TabFamily) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    if (yield* store.find(sessionId)) return
    const tab = { kind: "session", sessionId, projectPath } as const
    yield* store.append(tab)
    if (family !== undefined) {
      const bar = yield* store.barOf(projectPath)
      const newGroupId = (yield* store.isUngrouped(family.parentId)) ? null : crypto.randomUUID()
      yield* store.setBar(projectPath, placeChild(bar, sessionId, family, newGroupId))
    }
    yield* publishTabEvent("tab.opened", tab)
    yield* (yield* TabPushes).publish(projectPath)
  })

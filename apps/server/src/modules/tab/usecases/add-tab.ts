import { tabKey } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { insertAfterFamily } from "../rules/insert-after-family.ts"
import { publishTabEvent } from "./publish-tab-event.ts"
import { TabPushes } from "./tab-pushes.ts"
import { TabStore } from "./tab-store.ts"

export interface TabFamily {
  readonly parentId: string
  readonly descendants: ReadonlySet<string>
}

// A session tab the user did not open: at the end of the bar without `family`, the selection left as it is.
export const addTab = (sessionId: string, projectPath: string, family?: TabFamily) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    if (yield* store.find(sessionId)) return
    const tab = { kind: "session", sessionId, projectPath } as const
    yield* store.append(tab)
    if (family !== undefined) {
      const order = (yield* store.listByProject(projectPath)).map(tabKey)
      yield* store.setOrder(
        projectPath,
        insertAfterFamily(order, sessionId, family.parentId, family.descendants),
      )
    }
    yield* publishTabEvent("tab.opened", tab)
    yield* (yield* TabPushes).publish(projectPath)
  })

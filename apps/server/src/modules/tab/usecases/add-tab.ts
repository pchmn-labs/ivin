import { Effect } from "effect"
import { publishTabEvent } from "./publish-tab-event.ts"
import { TabPushes } from "./tab-pushes.ts"
import { TabStore } from "./tab-store.ts"

// A session tab opened for a plugin or a mini-app: at the end of the bar, the selection left as it is.
export const addTab = (sessionId: string, projectPath: string) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    if (yield* store.find(sessionId)) return
    const tab = { kind: "session", sessionId, projectPath } as const
    yield* store.append(tab)
    yield* publishTabEvent("tab.opened", tab)
    yield* (yield* TabPushes).publish(projectPath)
  })

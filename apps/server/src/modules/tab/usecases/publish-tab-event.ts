import type { Tab } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { apiTab } from "../../plugin/rules/api-tab.ts"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"

export const publishTabEvent = (kind: "tab.opened" | "tab.closed", tab: Tab) =>
  Effect.gen(function* () {
    yield* (yield* PluginBridge).publish(
      kind,
      Effect.sync(() => ({ kind, tab: apiTab(tab) })),
    )
  })

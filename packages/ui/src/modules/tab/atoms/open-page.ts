import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import type { SubView } from "@ivin/contracts/tab"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { tabsOf } from "./list-tabs.ts"

export const openPage = Effect.fnUntraced(function* (projectPath: string, page: SubView) {
  const client = yield* rpcClient(TabRpcs)
  const tabs = yield* client["tab.openPage"]({ projectPath, page })
  yield* tabsOf(projectPath).set(tabs)
  return tabs
})

export const openPageAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly page: SubView
}>()(({ projectPath, page }) => openPage(projectPath, page))

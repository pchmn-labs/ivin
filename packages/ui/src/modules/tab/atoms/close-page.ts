import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { pageTabKey, type SubView } from "@ivin/contracts/tab"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { closingTab } from "./close-tab.ts"

export const closePage = Effect.fnUntraced(function* (projectPath: string, page: SubView) {
  const client = yield* ServerClient
  return yield* closingTab(
    projectPath,
    pageTabKey(page),
  )(client["tab.closePage"]({ projectPath, page }))
})

export const closePageAtom = serverRuntime
  .fn<{ readonly projectPath: string; readonly page: SubView }>()(
    ({ projectPath, page }) => closePage(projectPath, page),
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)

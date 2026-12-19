import { Effect, Stream } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { tabsOf } from "./list-tabs.ts"

export const pushedTabsAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* ServerClient
    yield* client["tab.watchPushed"]().pipe(
      Stream.runForEach((tabs) => tabsOf(tabs.projectPath).set(tabs)),
    )
  }),
)

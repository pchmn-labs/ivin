import { TabRpcs } from "@ivin/contracts/tab"
import { Effect, Stream } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { sideColumnOf } from "./get-side-column.ts"
import { subViewsOf } from "./list-sub-views.ts"
import { tabsOf } from "./list-tabs.ts"

export const pushedTabsAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* rpcClient(TabRpcs)
    yield* Effect.all(
      [
        client["tab.watchPushed"]().pipe(
          Stream.runForEach((tabs) => tabsOf(tabs.projectPath).set(tabs)),
        ),
        client["tab.watchPushedSubViews"]().pipe(
          Stream.runForEach(({ workingFolder, subViews, sideColumn }) =>
            Effect.andThen(
              subViewsOf(subViews.sessionId, workingFolder).set(subViews),
              sideColumnOf(sideColumn.sessionId, workingFolder).set(sideColumn),
            ),
          ),
        ),
      ],
      { concurrency: "unbounded" },
    )
  }),
)

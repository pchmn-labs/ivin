import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { tabKey, type ProjectTabs } from "@ivin/contracts/tab"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { forgetSessionAtom } from "../../session/atoms/forget-session.ts"
import { tabsOf } from "./list-tabs.ts"

// Hides the tab named by `key` (a `tabKey`) until `run` answers with the bar the server keeps.
export const closingTab =
  (projectPath: string, key: string) =>
  <E, R>(run: Effect.Effect<ProjectTabs, E, R>) =>
    Effect.gen(function* () {
      const client = yield* rpcClient(TabRpcs)
      const tabs = tabsOf(projectPath)
      const settle = Atom.update(tabs.closing, (keys) => keys.filter((each) => each !== key))
      yield* Atom.update(tabs.closing, (keys) => [...keys, key])
      return yield* run.pipe(
        Effect.tap(tabs.set),
        // The server may have closed the tab before it failed.
        Effect.onError(() =>
          client["tab.list"]({ projectPath }).pipe(Effect.flatMap(tabs.set), Effect.ignore),
        ),
        Effect.ensuring(settle),
      )
    })

export const closeTabAtom = serverRuntime
  .fn<{
    readonly projectPath: string
    readonly sessionId: string
    readonly discardEdits?: boolean
  }>()(
    Effect.fnUntraced(function* ({ projectPath, sessionId, discardEdits = false }) {
      const client = yield* rpcClient(TabRpcs)
      // Never fails: a result shared between concurrent closes would blame the wrong tab.
      yield* closingTab(
        projectPath,
        sessionId,
      )(client["tab.close"]({ sessionId })).pipe(
        // A tab opened again before the close was answered keeps what it has.
        Effect.andThen((tabs) =>
          tabs.tabs.some((tab) => tabKey(tab) === sessionId)
            ? Effect.void
            : Atom.set(forgetSessionAtom, {
                sessionId,
                keepDraft: true,
                keepUnsaved: !discardEdits,
              }),
        ),
        Effect.catchCause(() => Effect.void),
      )
    }),
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)

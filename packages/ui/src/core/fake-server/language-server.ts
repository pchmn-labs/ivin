import { Effect, PubSub, Stream } from "effect"
import { LanguageServerNotFound, type LanguageServerEvent } from "@ivin/contracts/language-server"
import type { RpcHandlers } from "./state.ts"
import type { FakeLanguageServer } from "./types.ts"

export const makeLanguageServer = () => {
  const languageEvents = Effect.runSync(PubSub.unbounded<LanguageServerEvent>())
  let languageListeners = 0
  const unheardMessages: Array<LanguageServerEvent> = []
  const languageServer: FakeLanguageServer = {
    resolutions: new Map(),
    emit: (event) => {
      if (languageListeners === 0 && event._tag === "message") unheardMessages.push(event)
      else void Effect.runSync(PubSub.publish(languageEvents, event))
    },
    onSend: null,
    unknown: false,
    sent: [],
    shows: [],
  }
  const handlers = {
    "languageServer.resolve": ({ path }: { path: string }) =>
      Effect.succeed(
        languageServer.resolutions.get(path) ?? {
          _tag: "unavailable" as const,
          reason: "none" as const,
        },
      ),
    "languageServer.messages": ({ serverId }: { serverId: string }) =>
      Stream.unwrap(
        Effect.suspend(() =>
          languageServer.unknown
            ? Effect.fail(new LanguageServerNotFound({ serverId }))
            : Effect.void,
        ).pipe(
          Effect.andThen(
            Effect.map(PubSub.subscribe(languageEvents), (subscription) => {
              languageListeners++
              for (const event of unheardMessages.splice(0)) {
                Effect.runSync(PubSub.publish(languageEvents, event))
              }
              return Stream.fromSubscription(subscription).pipe(
                Stream.ensuring(Effect.sync(() => void languageListeners--)),
              )
            }),
          ),
        ),
      ),
    "languageServer.send": ({ data }: { data: string }) =>
      Effect.sync(() => {
        languageServer.sent.push(data)
        languageServer.onSend?.(data)
      }),
    "languageServer.show": ({ viewId, shown }: { viewId: string; shown: boolean }) =>
      Effect.sync(() => void languageServer.shows.push({ viewId, shown })),
  } satisfies Partial<RpcHandlers>
  return { handlers, controls: { languageServer } }
}

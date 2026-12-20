import { Effect, PubSub, Stream } from "effect"
import {
  LanguageServerNotFound,
  LanguageServerRpcs,
  type LanguageServerEvent,
  type LanguageServerResolution,
} from "@ivin/contracts/language-server"

export interface FakeLanguageServer {
  // What `languageServer.resolve` answers, by path; `none` when missing here.
  readonly resolutions: Map<string, LanguageServerResolution>
  // Streams an event to the `languageServer.messages` calls running now; a message is kept for the
  // next call when none runs.
  readonly emit: (event: LanguageServerEvent) => void
  onSend: ((data: string) => void) | null
  // Makes `languageServer.messages` fail as a server the process no longer knows.
  unknown: boolean
  readonly sent: Array<string>
  readonly shows: Array<{ readonly viewId: string; readonly shown: boolean }>
}

export const fakeLanguageServerSlice = () => {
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
  const handlers = LanguageServerRpcs.of({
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
  })
  return { group: LanguageServerRpcs, handlers, controls: { languageServer } }
}

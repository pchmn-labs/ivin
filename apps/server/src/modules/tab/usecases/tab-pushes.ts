import { Context, Effect, Layer, PubSub, Stream } from "effect"

// The projects whose tabs, and sessions whose sub-views, the server changed without the window asking.
export class TabPushes extends Context.Service<
  TabPushes,
  {
    readonly publish: (projectPath: string) => Effect.Effect<void>
    readonly changes: Stream.Stream<string>
    readonly publishSubViews: (sessionId: string) => Effect.Effect<void>
    readonly subViewChanges: Stream.Stream<string>
  }
>()("ivin/server/TabPushes") {}

export const layerTabPushes = Layer.effect(TabPushes)(
  Effect.gen(function* () {
    const pubsub = yield* PubSub.unbounded<string>()
    const subViewPubsub = yield* PubSub.unbounded<string>()
    return {
      publish: (projectPath) => PubSub.publish(pubsub, projectPath).pipe(Effect.asVoid),
      changes: Stream.fromPubSub(pubsub),
      publishSubViews: (sessionId) => PubSub.publish(subViewPubsub, sessionId).pipe(Effect.asVoid),
      subViewChanges: Stream.fromPubSub(subViewPubsub),
    }
  }),
)

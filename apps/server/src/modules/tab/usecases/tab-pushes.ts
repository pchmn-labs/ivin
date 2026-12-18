import { Context, Effect, Layer, PubSub, Stream } from "effect"

// The projects whose tabs the server changed without the window asking.
export class TabPushes extends Context.Service<
  TabPushes,
  {
    readonly publish: (projectPath: string) => Effect.Effect<void>
    readonly changes: Stream.Stream<string>
  }
>()("ivin/server/TabPushes") {}

export const layerTabPushes = Layer.effect(TabPushes)(
  Effect.gen(function* () {
    const pubsub = yield* PubSub.sliding<string>(64)
    return {
      publish: (projectPath) => PubSub.publish(pubsub, projectPath).pipe(Effect.asVoid),
      changes: Stream.fromPubSub(pubsub),
    }
  }),
)

import type { Harness } from "@ivin/contracts/session"
import { Context, Effect, Layer } from "effect"
import { HarnessProvider } from "./harness-provider.ts"

export type Provider = HarnessProvider["Service"]

export class Harnesses extends Context.Service<
  Harnesses,
  {
    // In the order the server falls back on when the default harness is not installed.
    readonly providers: ReadonlyArray<Provider>
    // Null when this server runs no such harness.
    readonly of: (harness: Harness) => Provider | null
    // Whether its program is on the PATH, looked up again at each call; a harness that runs none is.
    readonly installed: (provider: Provider) => Effect.Effect<boolean>
  }
>()("ivin/harness/Harnesses") {}

export const harnessesOf = (providers: ReadonlyArray<Provider>): Harnesses["Service"] => ({
  providers,
  of: (harness) => providers.find((provider) => provider.id === harness) ?? null,
  installed: (provider) =>
    Effect.map(provider.program, (program) => program === null || program.path !== null),
})

export const layerHarnesses = <E, R>(layers: ReadonlyArray<Layer.Layer<HarnessProvider, E, R>>) =>
  Layer.effect(Harnesses)(
    Effect.map(
      Effect.forEach(layers, (layer) =>
        Effect.map(Layer.build(layer), (context) => Context.get(context, HarnessProvider)),
      ),
      harnessesOf,
    ),
  )

import {
  type HarnessProvider,
  layerHarnesses,
  layerScripted,
  type ScriptedElement,
} from "@ivin/harness"
import { Effect, Layer, type Scope } from "effect"
import { type Rpc, type RpcClient, type RpcGroup, RpcTest } from "effect/rpc"
import {
  type BaseServerOptions,
  type ClientOf,
  layerTestInfra,
  newDatabase,
} from "./test-server-base.ts"

export { newDatabase, type ClientOf }

export interface ServerOptions<Services = never> extends BaseServerOptions<Services> {
  readonly turns?: readonly (readonly ScriptedElement[])[]
  readonly scripted?: Parameters<typeof layerScripted>[1]
  // Replaces the one scripted harness `turns` and `scripted` describe.
  readonly harnesses?: ReadonlyArray<Layer.Layer<HarnessProvider>>
}

export const layerTestBase = ({
  turns = [],
  scripted,
  harnesses,
  ...base
}: Omit<ServerOptions, "services"> = {}) =>
  Layer.mergeAll(
    layerTestInfra(base),
    layerHarnesses(harnesses ?? [layerScripted(turns, scripted)]),
  )

// Builds a test server mounting only the given RpcGroup, handler layer, and service layer.
export const testServerFor = <R extends Rpc.Any, HE, HR, SS = never, SE = never, SR = never>(
  group: RpcGroup.RpcGroup<R>,
  handlerLayer: Layer.Layer<Rpc.ToHandler<R>, HE, HR>,
  defaultServices: Layer.Layer<SS, SE, SR> = Layer.empty as unknown as Layer.Layer<SS, SE, SR>,
) => {
  const makeClient = () => RpcTest.makeClient(group)
  type Client = RpcClient.RpcClient<R>

  const serverLayer = (options: ServerOptions<Layer.Layer<SS, SE, SR>> = {}) => {
    const { services = defaultServices, ...base } = options
    return handlerLayer.pipe(Layer.provideMerge(services), Layer.provideMerge(layerTestBase(base)))
  }

  type ServerLayer = ReturnType<typeof serverLayer>
  type ServerServices = Layer.Success<ServerLayer>

  const withServer = <A, E>(
    use: (client: Client) => Effect.Effect<A, E, ServerServices | Scope.Scope>,
    ...args: [Layer.Services<ServerLayer>] extends [never]
      ? [options?: ServerOptions<Layer.Layer<SS, SE, SR>>]
      : [missing: Layer.Services<ServerLayer>]
  ) =>
    Effect.runPromise(
      makeClient().pipe(
        Effect.flatMap(use),
        Effect.provide(
          serverLayer(args[0] as ServerOptions<Layer.Layer<SS, SE, SR>> | undefined) as Layer.Layer<
            ServerServices,
            HE | SE,
            never
          >,
        ),
        Effect.scoped,
      ),
    )

  return { makeClient, serverLayer, withServer }
}

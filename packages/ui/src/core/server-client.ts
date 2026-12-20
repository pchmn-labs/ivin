import { LogRpcs } from "@ivin/contracts/log"
import { layerClientProtocolMessagePort } from "@ivin/state/rpc-client-protocol"
import { Cause, Context, Deferred, Effect, Layer, Scope, Stream } from "effect"
import type { Rpc, RpcClientError, RpcGroup } from "effect/rpc"
import { RpcClient } from "effect/rpc"
import { Atom } from "effect/reactivity"
import "./desktop-bridge.ts"
import { errorReport } from "../modules/log/rules/error-report.ts"

class RpcClients extends Context.Service<
  RpcClients,
  {
    readonly get: <Rpcs extends Rpc.Any>(
      group: RpcGroup.RpcGroup<Rpcs>,
    ) => Effect.Effect<
      RpcClient.RpcClient<Rpcs, RpcClientError.RpcClientError>,
      never,
      Rpc.MiddlewareClient<Rpcs>
    >
  }
>()("ivin/ui/RpcClients") {}

export const rpcClient = <Rpcs extends Rpc.Any>(group: RpcGroup.RpcGroup<Rpcs>) =>
  Effect.flatMap(RpcClients, (clients) => clients.get(group))

// The preload answers this window message with a port to the server, see apps/desktop/src/preload.ts.
const requestServerPort = (signal: AbortSignal) =>
  new Promise<MessagePort>((resolve) => {
    // The id keeps a client that is still waiting from taking the port the next one asked for.
    const id = crypto.randomUUID()
    const onMessage = (event: MessageEvent) => {
      const [port] = event.ports
      const data = event.data as { type?: unknown; id?: unknown } | null
      if (event.source !== window || data?.type !== "ivin:rpc-port" || data.id !== id || !port) {
        return
      }
      window.removeEventListener("message", onMessage)
      resolve(port)
    }
    window.addEventListener("message", onMessage)
    signal.addEventListener("abort", () => window.removeEventListener("message", onMessage))
    window.postMessage({ type: "ivin:request-rpc-port", id }, "*")
  })

// A new layer each time: layers are memoized by identity, and a restarted server needs a new port.
export const makeServerClientLayer = (): Layer.Layer<RpcClient.Protocol> =>
  Layer.unwrap(
    Effect.gen(function* () {
      const port = yield* Effect.acquireRelease(Effect.promise(requestServerPort), (port) =>
        Effect.sync(() => port.close()),
      )
      return layerClientProtocolMessagePort({
        onMessage: (handler) => {
          port.onmessage = (event) => handler(event.data)
        },
        postMessage: (data) => port.postMessage(data),
        onLost: (handler) =>
          window.ivin.onServerState((state) => {
            if (state.kind !== "running") handler()
          }),
      })
    }),
  )

const reportingRpcFailures = <E, R>(layer: Layer.Layer<RpcClient.Protocol, E, R>) =>
  Layer.effect(RpcClients)(
    Effect.gen(function* () {
      const protocol = yield* RpcClient.Protocol
      const scope = yield* Effect.scope
      const cache = new WeakMap<object, Deferred.Deferred<unknown>>()

      const report = (action: string) => (cause: Cause.Cause<unknown>) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.void
          : get(LogRpcs).pipe(
              Effect.flatMap((client) =>
                client["log.writeError"](errorReport(action, Cause.squash(cause))),
              ),
              Effect.ignore,
            )

      const wrap = <T extends object>(client: T): T =>
        new Proxy(client, {
          get: (target, key, receiver) => {
            const value: unknown = Reflect.get(target, key, receiver)
            // A failed report is not reported again, or a lost server would loop.
            if (
              typeof key !== "string" ||
              key === "log.writeError" ||
              typeof value !== "function"
            ) {
              return value
            }
            return (...args: Array<unknown>) => {
              const result: unknown = value.apply(target, args)
              if (Stream.isStream(result)) return result.pipe(Stream.tapCause(report(key)))
              if (Effect.isEffect(result)) return result.pipe(Effect.tapCause(report(key)))
              return result
            }
          },
        })

      const get = <Rpcs extends Rpc.Any>(
        group: RpcGroup.RpcGroup<Rpcs>,
      ): Effect.Effect<
        RpcClient.RpcClient<Rpcs, RpcClientError.RpcClientError>,
        never,
        Rpc.MiddlewareClient<Rpcs>
      > =>
        Effect.suspend(() => {
          const existing = cache.get(group)
          if (existing !== undefined) {
            return Deferred.await(existing) as Effect.Effect<
              RpcClient.RpcClient<Rpcs, RpcClientError.RpcClientError>
            >
          }
          const deferred = Deferred.makeUnsafe<unknown>()
          cache.set(group, deferred)
          return Effect.uninterruptible(
            RpcClient.make(group).pipe(
              Effect.provideService(RpcClient.Protocol, protocol),
              Effect.provideService(Scope.Scope, scope),
              // Let `RpcClient.make`'s forked `run` fiber register its clientId before the first request sends.
              Effect.tap(() => Effect.yieldNow),
              Effect.map((client) => wrap(client)),
              Effect.tap((client) => Deferred.succeed(deferred, client)),
            ),
          )
        })

      return { get }
    }),
  ).pipe(Layer.provideMerge(layer))

// Tests replace this layer through the registry's initial values.
export const serverClientLayerAtom = Atom.make(makeServerClientLayer())

export const serverRuntime = Atom.runtime((get) => reportingRpcFailures(get(serverClientLayerAtom)))

import { DateTime, Effect, Layer, Stream } from "effect"
import type { Rpc, RpcClientError } from "effect/rpc"
import { RpcClient, RpcGroup, RpcServer } from "effect/rpc"
import { layerClientProtocolMessagePort } from "@ivin/state/rpc-client-protocol"
import { layerProtocolMessagePort } from "@ivin/state/rpc-server-protocol"

export interface FakeClock {
  readonly tick: () => DateTime.Utc
  readonly nextId: () => number
}

export const makeFakeClock = (): FakeClock => {
  let clock = 1_000
  let id = 1
  return {
    tick: () => DateTime.makeUnsafe((clock += 1_000)),
    nextId: () => id++,
  }
}

export interface FakeSlice<Controls extends Record<string, unknown> = Record<string, unknown>> {
  readonly group: RpcGroup.RpcGroup<any>
  readonly handlers: Record<string, any>
  readonly controls: Controls
}

export interface FakeRpcControls {
  readonly layer: Layer.Layer<RpcClient.Protocol>
  // Makes the next call of this RPC die, as a lost connection would; a `watch` RPC streams the death.
  readonly failNextCall: (rpc: string) => void
  // Makes every call of this RPC die, until `recoverCalls`: a feed that rebuilds fails again.
  readonly failCalls: (rpc: string) => void
  readonly recoverCalls: (rpc: string) => void
  // Makes listing the sessions of this project fail, until `recoverSessionsOf`.
  readonly failSessionsOf: (projectPath: string) => void
  readonly recoverSessionsOf: (projectPath: string) => void
  readonly callsOf: (rpc: string) => number
  // Makes the next call of this RPC wait until `release` is called, or die as `failNextCall`.
  readonly holdNextCall: (rpc: string) => {
    readonly release: () => void
    readonly fail: () => void
  }
  readonly call: <Rpcs extends Rpc.Any, A, E>(
    group: RpcGroup.RpcGroup<Rpcs>,
    run: (client: RpcClient.RpcClient<Rpcs, RpcClientError.RpcClientError>) => Effect.Effect<A, E>,
  ) => Promise<A>
}

type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (
  k: infer I,
) => void
  ? I
  : never

type SliceControls<Slices extends ReadonlyArray<FakeSlice<any>>> = Slices["length"] extends 0
  ? unknown
  : UnionToIntersection<Slices[number]["controls"]>

export const composeFakeServer = <const Slices extends ReadonlyArray<FakeSlice<any>>>(
  ...slices: Slices
): FakeRpcControls & SliceControls<Slices> => {
  const group: RpcGroup.RpcGroup<any> = (
    RpcGroup.make() as unknown as RpcGroup.RpcGroup<any>
  ).merge(...slices.map((slice) => slice.group))
  const rawHandlers: Record<string, unknown> = {}
  for (const slice of slices) {
    Object.assign(rawHandlers, slice.handlers)
  }

  const failing = new Set<string>()
  const failingUntilRecovered = new Set<string>()
  const failingSessionsFor = new Set<string>()
  const holding = new Map<string, Promise<boolean>>()
  const calls = new Map<string, number>()

  const failingClient = Object.fromEntries(
    Object.entries(rawHandlers).map(([rpc, call]) => [
      rpc,
      (...args: Array<unknown>) => {
        calls.set(rpc, (calls.get(rpc) ?? 0) + 1)
        const projectPath =
          rpc === "session.watch" || rpc === "session.list"
            ? (args[0] as { readonly projectPath?: string } | undefined)?.projectPath
            : undefined
        const run = () =>
          failing.delete(rpc) ||
          failingUntilRecovered.has(rpc) ||
          (projectPath !== undefined && failingSessionsFor.has(projectPath))
            ? /\.watch|searchText/.test(rpc)
              ? Stream.die(new Error(`${rpc} failed`))
              : Effect.die(new Error(`${rpc} failed`))
            : (call as (...a: Array<unknown>) => unknown)(...args)
        const held = holding.get(rpc)
        if (!held) return run()
        holding.delete(rpc)
        return Effect.promise(() => held).pipe(
          Effect.flatMap((ok) => {
            if (!ok) failing.add(rpc)
            return run() as Effect.Effect<unknown, unknown>
          }),
        )
      },
    ]),
  )

  const layer: Layer.Layer<RpcClient.Protocol> = Layer.unwrap(
    Effect.gen(function* () {
      // Replies sent in the same tick arrive together, async: a client registers a call after sending it.
      // The server listens a tick after the layer is built, so early requests wait for it.
      let toServer: ((data: unknown) => void) | null = null
      const early: Array<unknown> = []
      let toClient: (data: unknown) => void = () => {}
      const outbox: Array<unknown> = []
      const serverLayer = RpcServer.layer(group, { disableFatalDefects: true }).pipe(
        Layer.provide(group.toLayer(failingClient as never)),
        Layer.provide(
          layerProtocolMessagePort({
            onMessage: (handler) => {
              toServer = handler
              early.splice(0).forEach(handler)
            },
            postMessage: (data) => {
              if (outbox.push(data) === 1) {
                queueMicrotask(() => outbox.splice(0).forEach((reply) => toClient(reply)))
              }
            },
          }),
        ),
      )
      const hasLog = group.requests.has("log.writeError")
      const sendToServer = (data: unknown) => {
        if (!hasLog && typeof data === "string") {
          const parsed = JSON.parse(data) as {
            readonly _tag?: string
            readonly tag?: string
            readonly id?: string
          }
          if (
            parsed._tag === "Request" &&
            parsed.tag === "log.writeError" &&
            parsed.id !== undefined
          ) {
            const reply = JSON.stringify({
              _tag: "Exit",
              requestId: parsed.id,
              exit: { _tag: "Success", value: null },
            })
            if (outbox.push(reply) === 1) {
              queueMicrotask(() => outbox.splice(0).forEach((msg) => toClient(msg)))
            }
            return
          }
        }
        if (toServer) toServer(data)
        else early.push(data)
      }
      yield* Layer.build(serverLayer as Layer.Layer<never>)
      return layerClientProtocolMessagePort({
        onMessage: (handler) => void (toClient = handler),
        postMessage: sendToServer,
      })
    }),
  )

  const controls: FakeRpcControls = {
    layer,
    failNextCall: (rpc) => void failing.add(rpc),
    failCalls: (rpc) => void failingUntilRecovered.add(rpc),
    recoverCalls: (rpc) => void failingUntilRecovered.delete(rpc),
    failSessionsOf: (projectPath) => void failingSessionsFor.add(projectPath),
    recoverSessionsOf: (projectPath) => void failingSessionsFor.delete(projectPath),
    callsOf: (rpc: string) => calls.get(rpc) ?? 0,
    holdNextCall: (rpc) => {
      let settle!: (ok: boolean) => void
      holding.set(rpc, new Promise<boolean>((resolve) => (settle = resolve)))
      return { release: () => settle(true), fail: () => settle(false) }
    },
    call: (targetGroup, run) =>
      Effect.runPromise(
        Effect.scoped(
          RpcClient.make(targetGroup).pipe(
            Effect.tap(() => Effect.yieldNow),
            Effect.flatMap(run),
          ),
        ).pipe(Effect.provide(layer)),
      ),
  }

  const server = { ...controls }
  for (const slice of slices) {
    Object.defineProperties(server, Object.getOwnPropertyDescriptors(slice.controls))
  }
  return server as FakeRpcControls & SliceControls<Slices>
}

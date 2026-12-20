import { Effect, Layer, Stream } from "effect"
import { RpcClient, RpcServer } from "effect/rpc"
import { Rpcs } from "@ivin/contracts/rpcs"
import { layerClientProtocolMessagePort } from "@ivin/state/rpc-client-protocol"
import { layerProtocolMessagePort } from "@ivin/state/rpc-server-protocol"
import { ServerClient } from "../server-client.ts"
import type { RpcHandlers } from "./state.ts"
import type { FakeServer } from "./types.ts"

export const makeRpcLayer = <Handlers extends RpcHandlers>(client: Handlers) => {
  const failing = new Set<string>()
  const failingUntilRecovered = new Set<string>()
  const failingSessionsFor = new Set<string>()
  const holding = new Map<string, Promise<boolean>>()
  const calls = new Map<string, number>()
  const failingClient = Object.fromEntries(
    Object.entries(client).map(([rpc, call]) => [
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

  const layer = Layer.effect(ServerClient)(
    Effect.gen(function* () {
      // Replies sent in the same tick arrive together, async: a client registers a call after sending it.
      // The server listens a tick after the layer is built, so early requests wait for it.
      let toServer: ((data: unknown) => void) | null = null
      const early: Array<unknown> = []
      let toClient: (data: unknown) => void = () => {}
      const outbox: Array<unknown> = []
      const serverLayer = RpcServer.layer(Rpcs, { disableFatalDefects: true }).pipe(
        Layer.provide(Rpcs.toLayer(failingClient as Handlers)),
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
      yield* Layer.build(serverLayer)
      return yield* RpcClient.make(Rpcs).pipe(
        Effect.provide(
          layerClientProtocolMessagePort({
            onMessage: (handler) => void (toClient = handler),
            postMessage: (data) => (toServer ? toServer(data) : early.push(data)),
          }),
        ),
      )
    }),
  )
  return {
    layer,
    controls: {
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
    } satisfies Partial<FakeServer>,
  }
}

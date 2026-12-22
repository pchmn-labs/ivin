import {
  PluginActivateFailed,
  type PluginHandlerFailed,
  PluginHostRpcs,
} from "@ivin/contracts/plugin"
import { layerProtocolMessagePort } from "@ivin/state/rpc-server-protocol"
import { Effect, Layer, Stream } from "effect"
import { RpcServer } from "effect/rpc"
import { makePluginWorkers } from "./modules/plugin/adapters/plugin-workers.ts"
import { handlerFailed } from "./modules/plugin/rules/method-failure.ts"

const send = process.send?.bind(process)
if (send === undefined) throw new Error("The plugin host runs as a child of ivin's server.")

const extension = import.meta.url.endsWith(".ts") ? "ts" : "js"

const workers = makePluginWorkers(new URL(`./plugin-worker.${extension}`, import.meta.url))

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))

const handlers = PluginHostRpcs.toLayer(
  PluginHostRpcs.of({
    "pluginHost.activate": (plugin) =>
      Effect.tryPromise({
        try: () => workers.activate(plugin),
        catch: (error) => new PluginActivateFailed({ reason: reason(error) }),
      }).pipe(Effect.asVoid),
    "pluginHost.deactivate": ({ id }) => Effect.promise(() => workers.deactivate(id)),
    "pluginHost.ping": ({ group }) => Effect.promise(() => workers.ping(group)),
    "pluginHost.culprit": ({ group }) => Effect.sync(() => workers.culprit(group)),
    "pluginHost.restartGroup": ({ group }) => Effect.promise(() => workers.restartGroup(group)),
    "pluginHost.stopped": () => Stream.fromQueue(workers.stops),
    "pluginHost.logs": () => Stream.fromQueue(workers.logs),
    "pluginHost.calls": () => Stream.fromQueue(workers.calls),
    "pluginHost.reply": ({ reply }) => Effect.sync(() => workers.reply(reply)),
    "pluginHost.dispatch": (dispatch) =>
      Effect.tryPromise({
        try: (signal) => workers.dispatch(dispatch, signal),
        catch: handlerFailed,
      }) as Effect.Effect<never, PluginHandlerFailed>,
  }),
)

const port = {
  onMessage: (handler: (data: unknown) => void) => process.on("message", handler),
  postMessage: (data: string) => void send(data),
}

// The server's end closing the channel is the signal to stop.
process.on("disconnect", () => process.exit(0))

const serving = RpcServer.layer(PluginHostRpcs, { disableFatalDefects: true }).pipe(
  Layer.provide(handlers),
  Layer.provide(layerProtocolMessagePort(port)),
)

Effect.runFork(
  Layer.launch(
    Layer.effectDiscard(Effect.sync(() => send({ type: "ready" }))).pipe(
      Layer.provideMerge(serving),
    ),
  ),
)

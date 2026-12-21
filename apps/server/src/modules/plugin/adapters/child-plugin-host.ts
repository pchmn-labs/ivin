import { PluginActivateFailed, PluginHandlerFailed, PluginHostRpcs } from "@ivin/contracts/plugin"
import { layerClientProtocolMessagePort } from "@ivin/state/rpc-client-protocol"
import { Deferred, Effect, Layer, Stream, type Schema } from "effect"
import { RpcClient } from "effect/rpc"
import { spawn } from "node:child_process"
import { dirname, extname, join } from "node:path"
import {
  PluginHost,
  PluginHostNotStarted,
  type RunningPluginHost,
} from "../usecases/plugin-host.ts"
import { makePluginWorkers } from "./plugin-workers.ts"

const START_TIMEOUT = "15 seconds"

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))

// The plugin host's own workers, run by the server's process: the host's bundle sits beside its worker's.
const launchInServer = (entry: string) =>
  Effect.gen(function* () {
    const workers = yield* Effect.acquireRelease(
      Effect.sync(() => makePluginWorkers(join(dirname(entry), `plugin-worker${extname(entry)}`))),
      (workers) => Effect.promise(() => workers.stopAll()).pipe(Effect.timeoutOption("1 second")),
    )
    const host: RunningPluginHost = {
      activate: (plugin) =>
        Effect.tryPromise({
          try: () => workers.activate(plugin),
          catch: (error) => new PluginActivateFailed({ reason: reason(error) }),
        }).pipe(Effect.asVoid),
      deactivate: (id) => Effect.promise(() => workers.deactivate(id)),
      ping: (group) => Effect.promise(() => workers.ping(group)),
      logs: Stream.fromQueue(workers.logs),
      calls: Stream.fromQueue(workers.calls),
      reply: (reply) => Effect.sync(() => workers.reply(reply)),
      dispatch: (dispatch) =>
        Effect.tryPromise({
          try: (signal) => workers.dispatch(dispatch, signal) as Promise<Schema.Json>,
          catch: (error) => new PluginHandlerFailed({ reason: reason(error) }),
        }),
      culprit: (group) => Effect.sync(() => workers.culprit(group)),
      restartGroup: (group) => Effect.promise(() => workers.restartGroup(group)),
      stopped: Stream.fromQueue(workers.stops),
      exited: Effect.never,
    }
    return host
  })

// `runtime` runs `entry` as Node: the Electron binary in the desktop app, which `ELECTRON_RUN_AS_NODE` turns into Node.
export const layerChildPluginHost = (runtime: string, entry: string) =>
  Layer.succeed(PluginHost)({
    launchInServer: launchInServer(entry),
    launch: Effect.gen(function* () {
      const child = yield* Effect.acquireRelease(
        Effect.sync(() =>
          spawn(runtime, [entry], {
            stdio: ["ignore", "inherit", "inherit", "ipc"],
            env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
          }),
        ),
        (child) => Effect.sync(() => void child.kill("SIGKILL")),
      )
      const exited = yield* Deferred.make<{ reason: string }>()
      const ready = yield* Deferred.make<void>()
      child.on("error", (error) =>
        Effect.runSync(Deferred.succeed(exited, { reason: error.message })),
      )
      child.on("exit", (code, signal) =>
        Effect.runSync(
          Deferred.succeed(exited, {
            reason: signal === null ? `exit code ${code}` : `signal ${signal}`,
          }),
        ),
      )
      child.on("message", (message) => {
        if ((message as { type?: unknown } | null)?.type === "ready") {
          Effect.runSync(Deferred.succeed(ready, undefined))
        }
      })
      yield* Deferred.await(ready).pipe(
        Effect.raceFirst(
          Deferred.await(exited).pipe(
            Effect.flatMap(({ reason }) => Effect.fail(new PluginHostNotStarted({ reason }))),
          ),
        ),
        Effect.timeoutOrElse({
          duration: START_TIMEOUT,
          orElse: () => Effect.fail(new PluginHostNotStarted({ reason: "it did not start" })),
        }),
      )
      const client = yield* RpcClient.make(PluginHostRpcs).pipe(
        Effect.provide(
          layerClientProtocolMessagePort({
            onMessage: (handler) => child.on("message", handler),
            postMessage: (data) => {
              // Sent to a host that just exited: its `exited` already says so.
              if (child.connected) child.send(data)
            },
          }),
        ),
      )
      // A channel that fails means the process is going: `exited` or the missed heartbeat then ends the run.
      const host: RunningPluginHost = {
        activate: (plugin) =>
          client["pluginHost.activate"](plugin).pipe(
            Effect.catchTag("RpcClientError", () => Effect.never),
          ),
        deactivate: (id) =>
          client["pluginHost.deactivate"]({ id }).pipe(
            Effect.catchTag("RpcClientError", () => Effect.void),
          ),
        ping: (group) =>
          client["pluginHost.ping"]({ group }).pipe(
            Effect.catchTag("RpcClientError", () => Effect.never),
          ),
        logs: client["pluginHost.logs"]().pipe(
          Stream.catchTag("RpcClientError", () => Stream.empty),
        ),
        calls: client["pluginHost.calls"]().pipe(
          Stream.catchTag("RpcClientError", () => Stream.empty),
        ),
        reply: (reply) =>
          client["pluginHost.reply"]({ reply }).pipe(
            Effect.catchTag("RpcClientError", () => Effect.void),
          ),
        dispatch: (dispatch) =>
          client["pluginHost.dispatch"](dispatch).pipe(
            Effect.catchTag("RpcClientError", () => Effect.never),
          ),
        culprit: (group) =>
          client["pluginHost.culprit"]({ group }).pipe(
            Effect.catchTag("RpcClientError", () => Effect.succeed(null)),
          ),
        restartGroup: (group) =>
          client["pluginHost.restartGroup"]({ group }).pipe(
            Effect.catchTag("RpcClientError", () => Effect.never),
          ),
        stopped: client["pluginHost.stopped"]().pipe(
          Stream.catchTag("RpcClientError", () => Stream.empty),
        ),
        exited: Deferred.await(exited),
      }
      return host
    }),
  })

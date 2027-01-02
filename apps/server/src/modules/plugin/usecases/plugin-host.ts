import type {
  HostCall,
  HostCulprit,
  HostDispatch,
  HostGroupStopped,
  HostLog,
  HostReply,
  PluginActivateFailed,
  PluginGroup,
  PluginHandlerFailed,
} from "@ivin/contracts/plugin"
import type { Schema, Scope, Stream } from "effect"
import { Context, Data, Effect, Layer } from "effect"
import { LoginShellPath } from "../../../shared/usecases/login-shell-path.ts"

export class PluginHostNotStarted extends Data.TaggedError("PluginHostNotStarted")<{
  readonly reason: string
}> {}

export interface RunningPluginHost {
  // Starts the group's worker when it has none.
  readonly activate: (plugin: {
    readonly id: string
    readonly file: string
    readonly group: PluginGroup
    readonly dataDir: string | null
  }) => Effect.Effect<void, PluginActivateFailed>
  readonly deactivate: (id: string) => Effect.Effect<void>
  // Never answers while a plugin blocks the group's worker.
  readonly ping: (group: PluginGroup) => Effect.Effect<void>
  readonly logs: Stream.Stream<HostLog>
  // The `ctx` calls the plugins' halves make, until the process is gone.
  readonly calls: Stream.Stream<HostCall>
  readonly reply: (reply: HostReply) => Effect.Effect<void>
  readonly dispatch: (dispatch: HostDispatch) => Effect.Effect<Schema.Json, PluginHandlerFailed>
  // The plugin whose code holds the group's worker, null when none does.
  readonly culprit: (group: PluginGroup) => Effect.Effect<HostCulprit | null>
  // Ends the group's worker and what it ran; never answers while the worker is inside a synchronous native call.
  readonly restartGroup: (group: PluginGroup) => Effect.Effect<void>
  // The workers that ended without being asked to.
  readonly stopped: Stream.Stream<HostGroupStopped>
  // Ends when the process is gone.
  readonly exited: Effect.Effect<{ readonly reason: string }>
}

export interface PluginHostLauncher {
  // Ready when it answers a ping; killed when the scope closes.
  readonly launch: Effect.Effect<RunningPluginHost, PluginHostNotStarted, Scope.Scope>
  // The same workers run in the server's own process, for the built-in plugins; it never exits.
  readonly launchInServer: Effect.Effect<RunningPluginHost, never, Scope.Scope>
}

// Null when the server runs without a plugin host: no server half loads.
export const PluginHost = Context.Reference<PluginHostLauncher | null>("ivin/server/PluginHost", {
  defaultValue: () => null,
})

// The host process copies the PATH when it starts, so it waits for the login shell's; the server's own workers get it before each `exec` instead.
export const layerPluginHostAfterLoginShellPath = <E, R>(
  host: Layer.Layer<never, E, R>,
): Layer.Layer<never, E, R> =>
  Layer.effect(PluginHost)(
    Effect.gen(function* () {
      const inner = yield* PluginHost
      const { ready } = yield* LoginShellPath
      return inner === null
        ? null
        : {
            launch: Effect.andThen(ready, inner.launch),
            launchInServer: inner.launchInServer,
          }
    }),
  ).pipe(Layer.provide(host))

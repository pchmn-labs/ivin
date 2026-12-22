import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect, type Exit } from "effect"
import type { AtomRegistry } from "effect/reactivity"
import type { Json } from "@ivin/plugin-api/ui"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

interface MethodCallRequest {
  readonly method: string
  readonly args: Json
  readonly settle: (exit: Exit.Exit<Json, unknown>) => void
}

const callMethodAtom = serverRuntime.fn<MethodCallRequest>()(
  Effect.fnUntraced(function* ({ method, args, settle }) {
    const client = yield* rpcClient(PluginRpcs)
    yield* client["plugin.callMethod"]({ method, args }).pipe(Effect.exit, Effect.map(settle))
  }),
  { concurrent: true },
)

export const callMethod = (registry: AtomRegistry.AtomRegistry, method: string, args: Json) =>
  new Promise<Exit.Exit<Json, unknown>>((resolve) => {
    // An atom nothing mounts is disposed at once, which would interrupt the call.
    const unmount = registry.mount(callMethodAtom)
    registry.set(callMethodAtom, {
      method,
      args,
      settle: (exit) => {
        unmount()
        resolve(exit)
      },
    })
  })

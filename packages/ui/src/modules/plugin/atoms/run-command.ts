import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect, type Exit } from "effect"
import type { AtomRegistry } from "effect/reactivity"
import type { Json } from "@ivin/plugin-api/ui"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

interface ServerCommandRun {
  readonly command: string
  readonly args: Json
  readonly settle: (exit: Exit.Exit<Json, unknown>) => void
}

const runCommandAtom = serverRuntime.fn<ServerCommandRun>()(
  Effect.fnUntraced(function* ({ command, args, settle }) {
    const client = yield* rpcClient(PluginRpcs)
    yield* client["plugin.run"]({ command, args }).pipe(Effect.exit, Effect.map(settle))
  }),
  { concurrent: true },
)

export const runServerCommand = (
  registry: AtomRegistry.AtomRegistry,
  command: string,
  args: Json,
) =>
  new Promise<Exit.Exit<Json, unknown>>((resolve) => {
    // An atom nothing mounts is disposed at once, which would interrupt the command.
    const unmount = registry.mount(runCommandAtom)
    registry.set(runCommandAtom, {
      command,
      args,
      settle: (exit) => {
        unmount()
        resolve(exit)
      },
    })
  })

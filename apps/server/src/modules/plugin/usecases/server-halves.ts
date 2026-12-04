import type { PluginHalfState } from "@ivin/contracts/plugin"
import { Context, Effect, Layer } from "effect"

export interface ServerHalvesService {
  readonly set: (id: string, state: PluginHalfState) => Effect.Effect<void>
  readonly get: (id: string) => Effect.Effect<PluginHalfState | undefined>
  readonly setQuarantined: (id: string, quarantined: boolean) => Effect.Effect<void>
  readonly isQuarantined: (id: string) => Effect.Effect<boolean>
}

export class ServerHalves extends Context.Service<ServerHalves, ServerHalvesService>()(
  "ivin/server/ServerHalves",
) {}

export const layerServerHalves = Layer.sync(ServerHalves)(() => {
  const states = new Map<string, PluginHalfState>()
  const quarantined = new Set<string>()
  return {
    setQuarantined: (id, isIn) =>
      Effect.sync(() => void (isIn ? quarantined.add(id) : quarantined.delete(id))),
    isQuarantined: (id) => Effect.sync(() => quarantined.has(id)),
    set: (id, state) => Effect.sync(() => void states.set(id, state)),
    get: (id) => Effect.sync(() => states.get(id)),
  }
})

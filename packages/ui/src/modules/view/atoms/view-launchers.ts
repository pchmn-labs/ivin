import type { ViewLauncher } from "@ivin/plugin-api/ui"
import { Atom } from "effect/reactivity"

export interface PluginLauncher extends ViewLauncher {
  readonly pluginId: string
}

export const viewLaunchersAtom = Atom.make<ReadonlyArray<PluginLauncher>>([]).pipe(Atom.keepAlive)

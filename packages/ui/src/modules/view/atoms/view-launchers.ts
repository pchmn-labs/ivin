import type { ViewLauncher } from "@ivin/plugin-api/ui"
import { Atom } from "effect/reactivity"
import { shownInSelectedProject } from "../../plugin/atoms/plugins-only-in.ts"

export interface PluginLauncher extends ViewLauncher {
  readonly pluginId: string
}

export const viewLaunchersAtom = Atom.make<ReadonlyArray<PluginLauncher>>([]).pipe(Atom.keepAlive)

export const shownViewLaunchersAtom = shownInSelectedProject(viewLaunchersAtom)

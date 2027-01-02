import { Option } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { listBuiltinPluginsAtom } from "../../plugin/atoms/list-builtin-plugins.ts"
import { listPluginsAtom } from "../../plugin/atoms/list-plugins.ts"
import { contributionsAtom } from "../../plugin/atoms/contributions.ts"
import { settingsPageSections, type PluginEntry } from "../rules/settings-page-sections.ts"
import { pluginSettingsAtom } from "./settings.ts"

export const settingsPageOpenAtom = Atom.make(false).pipe(Atom.keepAlive)
export const settingsSectionAtom = Atom.make("sessions").pipe(Atom.keepAlive)

export const settingsPageSectionsAtom = Atom.readable((get) => {
  const plugins = new Map<string, PluginEntry>()
  for (const result of [get(listBuiltinPluginsAtom), get(listPluginsAtom)]) {
    // The lists of a lost server still name the plugins on screen.
    for (const plugin of Option.getOrElse(AsyncResult.value(result), () => []))
      if (plugin._tag === "compiled") {
        plugins.set(plugin.id, {
          name: plugin.name,
          ...(plugin.settingsSection !== undefined && { settingsSection: plugin.settingsSection }),
          ...(plugin.icon !== undefined && { icon: plugin.icon }),
        })
      }
  }
  return settingsPageSections(
    get(pluginSettingsAtom),
    get(contributionsAtom)
      .filter(({ slot }) => slot === "settings.section")
      .map(({ pluginId }) => pluginId),
    plugins,
  )
})

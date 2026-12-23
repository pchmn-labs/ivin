import type { ThemeScheme } from "@ivin/contracts/theme"
import {
  settingSections,
  isSettingsSectionKey,
  type PluginSetting,
  type SettingsSectionKey,
} from "@ivin/contracts/setting"

export interface PageSetting {
  readonly path: string
  readonly label: string
  readonly description: string
  readonly choices?: ReadonlyArray<{ readonly value: string; readonly label: string }>
  readonly themeFor?: ThemeScheme
  readonly count?: { readonly min: number; readonly unit: string }
  readonly plugin?: PluginSetting
}

export interface PageSection {
  readonly key: string
  readonly group: "app" | "plugins"
  readonly title: string
  readonly description: string
  readonly settings: ReadonlyArray<PageSetting>
  readonly pluginId?: string
  readonly icon?: string
  readonly pluginIds: ReadonlyArray<string>
}

export interface PluginEntry {
  readonly name: string
  readonly settingsSection?: string
  readonly icon?: string
}

const keybindings: PageSection = {
  key: "keybindings",
  group: "app",
  title: "Keybindings",
  description: "The keys that run each command. A change is saved to ~/.ivin/keybindings.json.",
  settings: [],
  pluginIds: [],
}

const installed: PageSection = {
  key: "installed",
  group: "plugins",
  title: "Installed",
  description: "Every plugin ivin runs: the ones it ships, your own and those of your projects.",
  settings: [],
  pluginIds: [],
}

const trust: PageSection = {
  key: "trust",
  group: "plugins",
  title: "Trust",
  description: "The plugins your trusted projects ship, and which of their changes run.",
  settings: [],
  pluginIds: [],
}

const pluginSetting = (setting: PluginSetting): PageSetting => ({
  path: `${setting.pluginId}.${setting.key}`,
  label: setting.title,
  description: setting.description,
  ...(setting.values !== undefined && {
    choices: setting.values.map((value) => ({ value, label: value })),
  }),
  plugin: setting,
})

// A dotted key is one the app generates for a view's placement, which shows in Views.
const sectionOfSetting = (
  setting: PluginSetting,
  plugins: ReadonlyMap<string, PluginEntry>,
): SettingsSectionKey | null => {
  if (setting.key.includes(".")) return "views"
  const named = plugins.get(setting.pluginId)?.settingsSection
  return isSettingsSectionKey(named) ? named : null
}

export const settingsPageSections = (
  pluginSettings: ReadonlyArray<PluginSetting>,
  // The plugins with a settings.section contribution.
  pluginsWithOwnSection: ReadonlyArray<string>,
  plugins: ReadonlyMap<string, PluginEntry> = new Map(),
): ReadonlyArray<PageSection> => {
  const hosted = new Map<SettingsSectionKey, PluginSetting[]>()
  const own = new Map<string, { name: string; settings: PluginSetting[] }>()
  for (const setting of pluginSettings) {
    const key = sectionOfSetting(setting, plugins)
    if (key !== null) {
      hosted.set(key, [...(hosted.get(key) ?? []), setting])
      continue
    }
    const entry = own.get(setting.pluginId) ?? { name: setting.pluginName, settings: [] }
    entry.settings.push(setting)
    own.set(setting.pluginId, entry)
  }
  const contributedTo = new Map<SettingsSectionKey, string[]>()
  for (const id of pluginsWithOwnSection) {
    const named = plugins.get(id)?.settingsSection
    if (isSettingsSectionKey(named)) {
      contributedTo.set(named, [...(contributedTo.get(named) ?? []), id])
    } else if (!own.has(id)) {
      own.set(id, { name: plugins.get(id)?.name ?? id, settings: [] })
    }
  }
  const app = settingSections.map((section): PageSection => {
    const fromPlugins = hosted.get(section.key) ?? []
    const ids = new Set([
      ...fromPlugins.map(({ pluginId }) => pluginId),
      ...(contributedTo.get(section.key) ?? []),
    ])
    return {
      key: section.key,
      group: "app",
      title: section.title,
      description: section.description,
      settings: [...section.settings, ...fromPlugins.map(pluginSetting)],
      pluginIds: [...ids],
    }
  })
  const afterViews = app.findIndex((section) => section.key === "views") + 1
  return [
    ...app.slice(0, afterViews),
    keybindings,
    ...app.slice(afterViews),
    installed,
    trust,
    ...[...own].map(([pluginId, { name, settings }]): PageSection => {
      const icon = plugins.get(pluginId)?.icon
      return {
        key: `plugin:${pluginId}`,
        group: "plugins",
        title: name,
        description: `Settings of the ${name} plugin.`,
        settings: settings.map(pluginSetting),
        pluginId,
        ...(icon !== undefined && { icon }),
        pluginIds: [pluginId],
      }
    }),
  ]
}

export const sectionOfPlugin = (
  sections: ReadonlyArray<PageSection>,
  pluginId: string,
): PageSection | null =>
  sections.find((section) => section.pluginId === pluginId) ??
  sections.find((section) => section.pluginIds.includes(pluginId)) ??
  null

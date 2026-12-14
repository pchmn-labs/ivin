import type { PluginSetting } from "@ivin/contracts/setting"

export interface SettingChange {
  readonly pluginId: string
  readonly key: string
  readonly value: PluginSetting["value"]
}

export const settingChanges = (
  before: ReadonlyArray<PluginSetting>,
  after: ReadonlyArray<PluginSetting>,
): ReadonlyArray<SettingChange> => {
  // As JSON: a list setting is a new array each time the file is read.
  const previous = new Map(before.map((s) => [`${s.pluginId}\0${s.key}`, JSON.stringify(s.value)]))
  return after
    .filter((s) => previous.get(`${s.pluginId}\0${s.key}`) !== JSON.stringify(s.value))
    .map(({ pluginId, key, value }) => ({ pluginId, key, value }))
}

import type { PluginSetting } from "@ivin/contracts/setting"
import { expect, test } from "vitest"
import { settingChanges } from "./plugin-setting-changes.ts"

const setting = (pluginId: string, key: string, value: PluginSetting["value"]) =>
  ({ pluginId, key, value }) as PluginSetting

test("reports the settings whose value differs", () => {
  const before = [setting("p", "a", 1), setting("p", "b", "x")]
  const after = [setting("p", "a", 2), setting("p", "b", "x"), setting("q", "c", true)]
  expect(settingChanges(before, after)).toEqual([
    { pluginId: "p", key: "a", value: 2 },
    { pluginId: "q", key: "c", value: true },
  ])
})

test("a list read again from the file with the same items is no change", () => {
  const rules = () => [{ pattern: "figma", openIn: "ivin" }]
  expect(
    settingChanges([setting("p", "rules", rules())], [setting("p", "rules", rules())]),
  ).toEqual([])
})

import { settingSections, type SettingPath } from "@ivin/contracts/setting"

export const settingChoices = (path: SettingPath) =>
  settingSections.flatMap((section) => section.settings).find((setting) => setting.path === path)
    ?.choices ?? []

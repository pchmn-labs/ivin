import { KeybindingRpcs } from "@ivin/contracts/keybinding"
import { SettingRpcs } from "@ivin/contracts/setting"
import { editKeybindings } from "../../modules/keybinding/usecases/edit-keybindings.ts"
import { watchKeybindings } from "../../modules/keybinding/usecases/watch-keybindings.ts"
import { getSetting } from "../../modules/setting/usecases/get-setting.ts"
import { setSetting } from "../../modules/setting/usecases/set-setting.ts"
import { watchSettings } from "../../modules/setting/usecases/watch-settings.ts"

export const settingKeybindingHandlers = {
  ...KeybindingRpcs.of({
    "keybinding.watch": () => watchKeybindings,
    "keybinding.edit": ({ edits }) => editKeybindings(edits),
  }),
  ...SettingRpcs.of({
    "setting.watch": () => watchSettings,
    "setting.get": ({ path }) => getSetting(path),
    "setting.set": ({ path, value }) => setSetting(path, value),
  }),
}

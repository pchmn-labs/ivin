import { SettingRpcs } from "@ivin/contracts/setting"
import { layerCurrentSettings } from "../../modules/setting/usecases/current-settings.ts"
import { getSetting } from "../../modules/setting/usecases/get-setting.ts"
import { setSetting } from "../../modules/setting/usecases/set-setting.ts"
import { watchSettings } from "../../modules/setting/usecases/watch-settings.ts"
import { logFailures } from "./log-failures.ts"

export const layerSettingServices = layerCurrentSettings

export const settingHandlers = SettingRpcs.toLayer(
  logFailures(
    SettingRpcs.of({
      "setting.watch": () => watchSettings,
      "setting.get": ({ path }) => getSetting(path),
      "setting.set": ({ path, value }) => setSetting(path, value),
    }),
  ),
)

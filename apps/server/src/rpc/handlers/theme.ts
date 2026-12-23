import { ThemeRpcs } from "@ivin/contracts/theme"
import { watchThemes } from "../../modules/theme/usecases/watch-themes.ts"
import { logFailures } from "./log-failures.ts"

export const themeHandlers = ThemeRpcs.toLayer(
  logFailures(ThemeRpcs.of({ "theme.watch": () => watchThemes })),
)

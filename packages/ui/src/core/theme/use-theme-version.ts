import { useSyncExternalStore } from "react"
import { themeVersion, watchTheme } from "./theme-style.ts"

// Changes each time the `--iv-` variables have new values, for what reads them outside CSS.
export const useThemeVersion = () => useSyncExternalStore(watchTheme, themeVersion)

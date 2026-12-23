import { useAtomValue } from "@effect/atom-react"
import { useLayoutEffect } from "react"
import { showThemeCss } from "../../../core/theme/theme-style.ts"
import { storeThemes } from "../adapters/stored-themes.ts"
import { themesCssAtom } from "../atoms/themes.ts"

// Called once, by the window. Until the themes arrive, those of the last launch stay.
export function useApplyThemes() {
  const css = useAtomValue(themesCssAtom)
  useLayoutEffect(() => {
    if (css === null) return
    showThemeCss(css)
    storeThemes(css)
  }, [css])
}

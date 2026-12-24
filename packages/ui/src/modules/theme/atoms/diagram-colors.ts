import { windowColors } from "@ivin/diagram/colors"
import { Atom } from "effect/reactivity"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { userThemesAtom } from "./themes.ts"

export const windowDiagramColorsAtom = Atom.readable((get) => {
  const { window } = get(settingsAtom)
  const user = get(userThemesAtom)
  return { dark: windowColors("dark", window, user), light: windowColors("light", window, user) }
})

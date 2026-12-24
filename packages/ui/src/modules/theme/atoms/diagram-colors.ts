import { diagramColors } from "@ivin/diagram/colors"
import type { ThemeScheme } from "@ivin/contracts/theme"
import { Atom } from "effect/reactivity"
import { projectDefaultsOf } from "../../project/atoms/project-defaults.ts"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { userThemesAtom } from "./themes.ts"

export const diagramColorsOf = Atom.family((projectPath: string | undefined) =>
  Atom.readable((get) => {
    const { window } = get(settingsAtom)
    const user = get(userThemesAtom)
    const project =
      projectPath === undefined ? null : (get(projectDefaultsOf(projectPath))?.diagramTheme ?? null)
    const colors = (scheme: ThemeScheme) => diagramColors({ scheme, window, project, user })
    return { dark: colors("dark"), light: colors("light") }
  }),
)

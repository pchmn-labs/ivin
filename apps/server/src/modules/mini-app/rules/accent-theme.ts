import type { MiniAppAccent, MiniAppTheme } from "@ivin/contracts/mini-app"
import { hueOf, shiftNeutrals } from "./hue-shift.ts"

// A theme's accent may be the same colour as one of these, which must not follow it.
const NOT_THE_ACCENT =
  /^--iv-((project|syntax|git|diff|terminal)-|attention|question|danger|status-(waiting|asking|failed)$)/

// The theme with the hue in place of the window's accent, and its tinted neutrals moved to the hue.
// The tokens are computed, so every token derived from the accent holds its value as text.
export const themeWithAccent = (
  theme: MiniAppTheme,
  accent: MiniAppAccent | null,
): MiniAppTheme => {
  if (accent === null) return theme
  const { tokens } = theme
  const hue = `--iv-project-${accent}`
  const from = { accent: tokens["--iv-accent"], contrast: tokens["--iv-accent-contrast"] }
  const to = {
    accent: tokens[hue],
    hover: tokens[`${hue}-hover`],
    contrast: tokens[`${hue}-contrast`],
  }
  if (
    from.accent === undefined ||
    from.contrast === undefined ||
    to.accent === undefined ||
    to.hover === undefined ||
    to.contrast === undefined
  ) {
    return theme
  }
  const hueAngle = hueOf(to.accent)
  // A theme's hue can be as pale as a neutral, and it colours code, git and the accent itself.
  const hues = new Set(
    Object.entries(tokens).flatMap(([name, value]) =>
      /^--iv-project-hue-\d$/.test(name) ? [value] : [],
    ),
  )
  const next: Record<string, string> = {}
  for (const [name, value] of Object.entries(tokens)) {
    const recoloured = NOT_THE_ACCENT.test(name) ? value : value.replaceAll(from.accent, to.accent)
    next[name] =
      hueAngle === null || name.startsWith("--iv-project-")
        ? recoloured
        : shiftNeutrals(recoloured, hueAngle, hues)
  }
  next["--iv-accent-hover"] = to.hover
  next["--iv-accent-contrast"] = to.contrast
  // Flat's checked switch thumb is the accent's contrast; Relief's is a token of its own.
  if (tokens["--iv-switch-thumb-checked"] === from.contrast) {
    next["--iv-switch-thumb-checked"] = to.contrast
  }
  return { ...theme, tokens: next }
}

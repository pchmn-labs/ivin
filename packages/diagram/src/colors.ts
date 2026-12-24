import type { DiagramPalette } from "@ivin/contracts/diagram"
import { findTheme } from "@ivin/contracts/builtin-themes"
import {
  DEFAULT_THEME_ID,
  type HUE_NAMES,
  type ThemeScheme,
  type ThemeVariant,
  type UserTheme,
} from "@ivin/contracts/theme"
import { completeVariant, contrastOf, MIN_CONTRAST, mix } from "@ivin/contracts/theme-colors"

export interface DiagramColors {
  readonly scheme: ThemeScheme
  readonly ground: string
  readonly card: string
  readonly border: string
  readonly shadow: string
  readonly text: string
  readonly muted: string
  readonly accent: string
  readonly accentLight: string
  readonly onAccent: string
  readonly tile: string
  readonly band: string
  readonly categories: ReadonlyArray<string>
}

// Neighbours in this order are the easiest to tell apart in every built-in theme.
const CATEGORY_HUES: ReadonlyArray<(typeof HUE_NAMES)[number]> = [
  "orange",
  "blue",
  "green",
  "purple",
  "yellow",
  "teal",
]

// As light as the main card's text stays readable on it.
const lighter = (accent: string, ink: string) => {
  for (let share = 0.24; share > 0; share -= 0.02) {
    const color = mix("#ffffff", accent, share)
    if (contrastOf(ink, color) >= MIN_CONTRAST) return color
  }
  return accent
}

const colorsOf = (scheme: ThemeScheme, variant: ThemeVariant): DiagramColors => {
  const v = completeVariant(scheme, variant)
  const dark = scheme === "dark"
  return {
    scheme,
    ground: v.background,
    card: v.backgroundRaised,
    border: mix(v.text, v.backgroundRaised, dark ? 0.12 : 0.1),
    shadow: dark ? "#000000" : mix("#000000", v.text, 0.4),
    text: v.text,
    muted: v.textMuted,
    accent: v.accent,
    accentLight: lighter(v.accent, v.accentContrast),
    onAccent: v.accentContrast,
    tile: mix(v.accent, v.backgroundRaised, 0.14),
    band: mix(v.accent, v.background, 0.24),
    categories: CATEGORY_HUES.map((name) => v.hues[name]),
  }
}

const defaultVariant = (scheme: ThemeScheme) => findTheme(DEFAULT_THEME_ID, [])![scheme]!

// `own`: the diagram gives its colours, so it stands on its own ground in the window.
export type ShownColors = DiagramColors & { readonly own: boolean }

export const windowColors = (
  scheme: ThemeScheme,
  chosen: { readonly darkTheme: string; readonly lightTheme: string },
  user: ReadonlyArray<UserTheme>,
): ShownColors => {
  const id = scheme === "dark" ? chosen.darkTheme : chosen.lightTheme
  const variant = findTheme(id, user)?.[scheme] ?? defaultVariant(scheme)
  return { ...colorsOf(scheme, variant), own: false }
}

export const paletteColors = ({ background, text, accent }: DiagramPalette): ShownColors => {
  const scheme =
    contrastOf("#ffffff", background) > contrastOf("#000000", background) ? "dark" : "light"
  const { attention, danger, hues } = defaultVariant(scheme)
  return {
    ...colorsOf(scheme, { background, text, accent, attention, danger, hues }),
    own: true,
  }
}

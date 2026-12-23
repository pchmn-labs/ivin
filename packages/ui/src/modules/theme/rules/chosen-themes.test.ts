import { builtinThemes } from "@ivin/contracts/builtin-themes"
import type { UserTheme } from "@ivin/contracts/theme"
import { expect, test } from "vitest"
import { themeChoices, themeMessages, themesCss } from "./chosen-themes.ts"

const { dark, light: _, ...gruvbox } = builtinThemes.gruvbox
const onlyDark: UserTheme = {
  _tag: "valid",
  id: "night",
  theme: { ...gruvbox, name: "Gruvbox", dark: { ...dark!, background: "#010203" } },
}
const broken: UserTheme = {
  _tag: "invalid",
  id: "broken",
  problems: [{ reason: "missingField", field: "dark.accent" }],
}
const chosen = (darkTheme: string, lightTheme: string) => ({ darkTheme, lightTheme })

test("each list has the themes with that variant, and tells two themes of one name apart", () => {
  const user = [onlyDark, broken]
  expect(themeChoices("dark", user)).toEqual([
    { value: "forest", label: "Forest" },
    { value: "graphite", label: "Graphite" },
    { value: "gruvbox", label: "Gruvbox (gruvbox)" },
    { value: "catppuccin", label: "Catppuccin" },
    { value: "ayu", label: "Ayu" },
    { value: "terracotta", label: "Terracotta" },
    { value: "night", label: "Gruvbox (night)" },
  ])
  expect(themeChoices("light", user).map(({ value }) => value)).toEqual([
    "forest",
    "graphite",
    "gruvbox",
    "catppuccin",
    "ayu",
    "terracotta",
  ])
})

test("forest sets nothing, and another theme only the scheme it is chosen for", () => {
  expect(themesCss(chosen("forest", "forest"), [])).toBe("")
  const css = themesCss(chosen("night", "forest"), [onlyDark])
  expect(css).toMatch(/^@media \(prefers-color-scheme: dark\)/)
  expect(css).toContain("--iv-bg:#010203")
  expect(css).not.toContain("prefers-color-scheme: light")
})

test("a missing theme, a broken one and one without the variant give forest and a message", () => {
  const user = [onlyDark, broken]
  expect(themesCss(chosen("broken", "night"), user)).toBe("")
  expect(themeMessages(chosen("broken", "night"), user)).toEqual([
    "~/.ivin/themes/broken.json: dark.accent is missing.",
    "ivin uses Forest for window.darkTheme until ~/.ivin/themes/broken.json is valid.",
    'ivin uses Forest for window.lightTheme: the theme "night" has no light variant.',
  ])
  expect(themesCss(chosen("gone", "forest"), user)).toBe("")
  expect(themeMessages(chosen("gone", "forest"), [])).toEqual([
    "ivin uses Forest for window.darkTheme: there is no ~/.ivin/themes/gone.json.",
  ])
})

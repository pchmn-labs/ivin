import { expect, test } from "vitest"
import { builtinThemes } from "./builtin-themes.ts"
import { themeSchemes, type ThemeVariant } from "./theme.ts"
import { completeVariant, contrastOf, lowContrasts, themeTokens } from "./theme-colors.ts"

test("a contrast is the WCAG ratio, whichever colour comes first", () => {
  expect(contrastOf("#000000", "#ffffff")).toBe(21)
  expect(contrastOf("#777777", "#ffffff")).toBeCloseTo(4.48, 2)
  expect(contrastOf("#ffffff", "#777777")).toBeCloseTo(4.48, 2)
})

// Forest keeps the colours it had before themes could be chosen; every other theme has none.
const FOREST_LOW = {
  dark: ["textFaint"],
  light: ["attention", "danger", "hues.green", "hues.orange", "hues.teal", "hues.yellow"],
}

test("text on its ground has a contrast of at least 4.5 in every built-in theme, forest's known colours aside", () => {
  for (const [id, theme] of Object.entries(builtinThemes))
    for (const scheme of themeSchemes) {
      const low = lowContrasts(scheme, theme[scheme]!)
      if (id !== "forest") expect(low, `${id} ${scheme}`).toEqual([])
      else {
        expect([...new Set(low.map(({ text }) => text))].toSorted()).toEqual(FOREST_LOW[scheme])
        expect(Math.min(...low.map(({ contrast }) => contrast))).toBeGreaterThan(3.9)
      }
    }
})

test("the texts and grounds ivin computes are readable, even from a text barely readable itself", () => {
  const hues = {
    green: "#88cc88",
    blue: "#88aaff",
    yellow: "#ddcc66",
    purple: "#cc99ee",
    orange: "#ee9966",
    teal: "#66cccc",
  }
  const base = { accent: "#6699ff", attention: "#ffcc00", danger: "#ff6655", hues }
  const computed = (scheme: "dark" | "light", variant: ThemeVariant) =>
    lowContrasts(scheme, variant).filter(({ text }) => /^text|^accentContrast/.test(text))
  expect(computed("dark", { ...base, background: "#282828", text: "#a0a0a0" })).toEqual([])
  expect(computed("light", { ...base, background: "#ffffff", text: "#5c5c5c" })).toEqual([])
  expect(
    completeVariant("dark", { ...base, background: "#282828", text: "#eeeeee" }).textMuted,
  ).not.toBe("#eeeeee")
})

test("the selected tab stands out from the tab bar in every dark theme, even one whose bar is the lighter ground", () => {
  for (const [id, { dark }] of Object.entries(builtinThemes)) {
    const tab = themeTokens("dark", dark!)["--iv-tab-selected-bg"]!
    expect(contrastOf(tab, completeVariant("dark", dark!).backgroundCard), id).toBeGreaterThan(1.18)
  }
})

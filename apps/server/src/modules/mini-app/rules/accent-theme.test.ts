import type { MiniAppTheme } from "@ivin/contracts/mini-app"
import { expect, test } from "vitest"
import { themeWithAccent } from "./accent-theme.ts"

const theme: MiniAppTheme = {
  surface: "relief",
  colorScheme: "light",
  tokens: {
    "--iv-accent": "#2f6a3c",
    "--iv-accent-hover": "#265833",
    "--iv-accent-contrast": "#ffffff",
    "--iv-focus-ring": "#2f6a3c",
    "--iv-field-focus-border": "color-mix(in srgb, #2f6a3c 45%, rgba(42, 56, 28, 0.2))",
    "--iv-depth-primary": "inset 0 1px 0 color-mix(in srgb, #2f6a3c, white 18%)",
    "--iv-switch-thumb-checked": "#ffffff",
    "--iv-image-label-text": "#ffffff",
    "--iv-bg": "#eeede2",
    "--iv-text": "#1c2a1f",
    "--iv-danger": "#b8432b",
    "--iv-attention": "#8f6411",
    "--iv-project-hue-1": "#3d6496",
    "--iv-project-hue-1-hover": "#32527b",
    "--iv-project-hue-1-contrast": "#fefefe",
  },
}

test("an accent recolours the accent, every token derived from it and the tinted neutrals, not the signals", () => {
  expect(themeWithAccent(theme, "hue-1").tokens).toEqual({
    ...theme.tokens,
    "--iv-accent": "#3d6496",
    "--iv-accent-hover": "#32527b",
    "--iv-accent-contrast": "#fefefe",
    "--iv-focus-ring": "#3d6496",
    "--iv-field-focus-border": "color-mix(in srgb, #3d6496 45%, rgba(33, 52, 76, 0.2))",
    "--iv-depth-primary": "inset 0 1px 0 color-mix(in srgb, #3d6496, white 18%)",
    "--iv-switch-thumb-checked": "#fefefe",
    "--iv-bg": "#e6edf6",
    "--iv-text": "#1d2734",
  })
})

test("without an accent the theme is the window's", () => {
  expect(themeWithAccent(theme, null)).toBe(theme)
})

test("a signal, a hue, a syntax colour or a diff colour equal to the theme's accent keeps its colour", () => {
  const own = {
    "--iv-attention": "#2f6a3c",
    "--iv-status-waiting": "#2f6a3c",
    "--iv-project-hue-3": "#2f6a3c",
    "--iv-syntax-keyword": "#2f6a3c",
    "--iv-diff-added-hue": "#2f6a3c",
  }
  expect(
    themeWithAccent({ ...theme, tokens: { ...theme.tokens, ...own } }, "hue-1").tokens,
  ).toMatchObject(own)
})

test("a cream ground moved to blue stays a pale neutral", () => {
  const cream = { ...theme, tokens: { ...theme.tokens, "--iv-bg": "#fbf1c7" } }
  expect(themeWithAccent(cream, "hue-1").tokens["--iv-bg"]).toBe("#e3f2ff")
})

test("a hue as pale as a neutral keeps its colour, as the accent and in the code", () => {
  const rose = {
    ...theme,
    tokens: {
      ...theme.tokens,
      "--iv-project-hue-1": "#ebbcba",
      "--iv-project-hue-2": "#9ccfd8",
      "--iv-syntax-type": "#9ccfd8",
    },
  }
  expect(themeWithAccent(rose, "hue-1").tokens).toMatchObject({
    "--iv-accent": "#ebbcba",
    "--iv-syntax-type": "#9ccfd8",
  })
})

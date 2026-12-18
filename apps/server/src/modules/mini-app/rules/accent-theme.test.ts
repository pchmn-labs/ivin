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
    "--iv-project-hue-1": "#3d6496",
    "--iv-project-hue-1-hover": "#32527b",
    "--iv-project-hue-1-contrast": "#fefefe",
  },
}

test("an accent recolours the accent and every token derived from it", () => {
  expect(themeWithAccent(theme, "hue-1").tokens).toEqual({
    ...theme.tokens,
    "--iv-accent": "#3d6496",
    "--iv-accent-hover": "#32527b",
    "--iv-accent-contrast": "#fefefe",
    "--iv-focus-ring": "#3d6496",
    "--iv-field-focus-border": "color-mix(in srgb, #3d6496 45%, rgba(42, 56, 28, 0.2))",
    "--iv-depth-primary": "inset 0 1px 0 color-mix(in srgb, #3d6496, white 18%)",
    "--iv-switch-thumb-checked": "#fefefe",
  })
})

test("without an accent the theme is the window's", () => {
  expect(themeWithAccent(theme, null)).toBe(theme)
})

import { BUILTIN_THEME_IDS } from "@ivin/contracts/theme"
import { contrastOf } from "@ivin/contracts/theme-colors"
import { expect, test } from "vitest"
import { paletteColors, windowColors } from "./colors.ts"

test.each([
  { background: "#fbfaf7", text: "#1c1b3a", accent: "#2b2fd0" },
  { background: "#10131a", text: "#e8eaf0", accent: "#ffb020" },
  { background: "#ffffff", text: "#222222", accent: "#ffe27a" },
])("a diagram's own colours $accent on $background give readable texts", (palette) => {
  const c = paletteColors(palette)
  expect(c).toMatchObject({ own: true, ground: palette.background, accent: palette.accent })
  for (const [ink, ground] of [
    [c.text, c.card],
    [c.muted, c.card],
    [c.muted, c.ground],
    [c.onAccent, c.accent],
    [c.onAccent, c.accentLight],
  ] as const)
    expect(contrastOf(ink, ground)).toBeGreaterThanOrEqual(4.5)
})

const schemes = BUILTIN_THEME_IDS.flatMap((id) =>
  (["dark", "light"] as const).map((scheme) => ({ id, scheme })),
)

test.each(schemes)("$id $scheme: texts and category dots are visible", ({ id, scheme }) => {
  const c = windowColors(scheme, { darkTheme: id, lightTheme: id }, [])
  for (const [ink, ground] of [
    [c.text, c.card],
    [c.muted, c.card],
    [c.muted, c.ground],
    [c.onAccent, c.accent],
    [c.onAccent, c.accentLight],
  ] as const)
    expect(contrastOf(ink, ground)).toBeGreaterThanOrEqual(4.5)
  for (const dot of c.categories) expect(contrastOf(dot, c.card), dot).toBeGreaterThanOrEqual(3)
})

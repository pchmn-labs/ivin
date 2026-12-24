import { builtinThemes } from "@ivin/contracts/builtin-themes"
import { BUILTIN_THEME_IDS } from "@ivin/contracts/theme"
import { contrastOf } from "@ivin/contracts/theme-colors"
import { expect, test } from "vitest"
import { diagramColors } from "./colors.ts"

const window = { darkTheme: "forest", lightTheme: "forest" }

test("a project's theme draws its diagrams, in its other variant when it lacks the window's", () => {
  const user = [
    {
      _tag: "valid" as const,
      id: "night",
      theme: {
        formatVersion: 1 as const,
        name: "Night",
        dark: { ...builtinThemes.graphite.dark!, background: "#101010" },
      },
    },
  ]
  const own = diagramColors({ scheme: "light", window, project: "night", user })
  expect(own).toMatchObject({ own: true, scheme: "dark", ground: "#101010" })
  const gone = diagramColors({ scheme: "light", window, project: "gone", user })
  expect(gone).toEqual(diagramColors({ scheme: "light", window, project: null, user }))
  expect(gone.own).toBe(false)
})

const schemes = BUILTIN_THEME_IDS.flatMap((id) =>
  (["dark", "light"] as const).map((scheme) => ({ id, scheme })),
)

test.each(schemes)("$id $scheme: texts and category dots are visible", ({ id, scheme }) => {
  const c = diagramColors({
    scheme,
    window: { darkTheme: id, lightTheme: id },
    project: null,
    user: [],
  })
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

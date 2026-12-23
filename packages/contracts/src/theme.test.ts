import { expect, test } from "vitest"
import { builtinThemes } from "./builtin-themes.ts"
import { checkTheme, checkThemeText, themeProblemMessage, type ThemeCheck } from "./theme.ts"

const minimal = {
  background: "#101010",
  text: "#eeeeee",
  accent: "#88AAff",
  attention: "#ffcc00",
  danger: "#ff6655",
  hues: {
    green: "#88cc88",
    blue: "#88aaff",
    yellow: "#ddcc66",
    purple: "#cc99ee",
    orange: "#ee9966",
    teal: "#66cccc",
  },
}
const file = (dark: unknown) => ({ formatVersion: 1, name: "Mine", dark })
const messages = (check: ThemeCheck) => (check.ok ? [] : check.problems.map(themeProblemMessage))

test("a theme with one variant and only the required colours is valid", () => {
  expect(checkTheme(file(minimal))).toEqual({ ok: true, theme: file(minimal) })
})

test("each built-in theme is a valid theme file", () => {
  for (const theme of Object.values(builtinThemes)) expect(messages(checkTheme(theme))).toEqual([])
})

test("every problem names its field and what it takes", () => {
  const { accent: _, ...rest } = minimal
  const { green: __, ...hues } = minimal.hues
  expect(
    messages(
      checkTheme({
        ...file({
          ...rest,
          background: "#fff",
          border: "#333333",
          hues,
          syntax: { keyword: "red", constructor: "#ffffff" },
          terminal: [],
        }),
        name: " ",
      }),
    ),
  ).toEqual([
    "name takes a text that is not empty.",
    "dark.accent is missing.",
    'dark.background takes a colour written "#rrggbb".',
    "dark.hues.green is missing.",
    "dark.border is not a field of a theme.",
    'dark.syntax.keyword takes a colour written "#rrggbb".',
    "dark.syntax.constructor is not a field of a theme.",
    "dark.terminal takes an object.",
  ])
})

test("a file that is no theme at all says why", () => {
  const of = (text: string, id = "mine") => messages(checkThemeText(id, text))
  expect(of("{")).toEqual(["The file does not hold a JSON object."])
  expect(of("[]")).toEqual(["The file does not hold a JSON object."])
  expect(of('{ "formatVersion": 1, "name": "Mine" }')).toEqual([
    "The file has neither a dark nor a light variant.",
  ])
  expect(of('{ "formatVersion": 2, "gradients": [] }')).toEqual([
    "The file is made for a newer version of ivin.",
  ])
  expect(of(JSON.stringify(file(minimal)), "gruvbox")).toEqual([
    "A theme that ships with ivin has this name: rename the file.",
  ])
})

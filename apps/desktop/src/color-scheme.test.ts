import { expect, test } from "vitest"
import { colorSchemeFrom } from "./color-scheme.ts"

test("the window opens in the scheme the settings file names, else follows the system", () => {
  expect(colorSchemeFrom('{\n  // always light\n  "window": { "colorScheme": "light", },\n}')).toBe(
    "light",
  )
  expect(colorSchemeFrom('{ "window": { "colorScheme": "dark" } }')).toBe("dark")
  for (const file of [
    null,
    "{ nope",
    "[]",
    "3",
    '{ "window": 3 }',
    '{ "window": { "colorScheme": "sepia" } }',
  ]) {
    expect(colorSchemeFrom(file)).toBe("system")
  }
})

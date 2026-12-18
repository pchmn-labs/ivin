import { expect, test } from "vitest"
import { readThemeTokens } from "./theme.ts"

test("the tokens of the stylesheet are listed, as the window computes them", () => {
  const tokens = readThemeTokens()
  expect(Object.keys(tokens).length).toBeGreaterThan(10)
  expect(Object.keys(tokens).every((name) => name.startsWith("--iv-"))).toBe(true)
  expect(Object.values(tokens).every((value) => value !== "")).toBe(true)
})

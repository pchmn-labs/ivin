import { expect, test } from "vitest"
import { mixHex, searchColors } from "./search-colors.ts"

test("a colour mixes into the base as a hex colour", () => {
  expect(mixHex("#ffffff", "#000000", 0.5)).toBe("#808080")
})

test("a token that is not a hex colour is used as it is", () => {
  expect(mixHex("rgb(1, 2, 3)", "#000000", 0.5)).toBe("rgb(1, 2, 3)")
})

test("the search decorations come from the tokens", () => {
  const colors = searchColors((name) => (name === "--iv-attention" ? "#e2b04f" : "#0b110e"))
  expect(colors.activeMatchBackground).toBe("#e2b04f")
  expect(colors.matchBackground).toMatch(/^#[0-9a-f]{6}$/)
})

import { expect, test } from "vitest"
import { isBigPaste } from "./pasted-text.ts"

test("a paste is big past 20 lines or 3000 characters, whichever comes first", () => {
  expect(isBigPaste(Array(20).fill("a").join("\n"))).toBe(false)
  expect(isBigPaste(Array(21).fill("a").join("\n"))).toBe(true)
  expect(isBigPaste("a".repeat(3000))).toBe(false)
  expect(isBigPaste("a".repeat(3001))).toBe(true)
})

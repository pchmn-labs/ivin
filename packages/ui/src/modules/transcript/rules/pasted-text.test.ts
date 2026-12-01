import { expect, test } from "vitest"
import { pastedSize } from "./pasted-text.ts"

test("a paste is sized in lines, or in characters when it is one line", () => {
  expect(pastedSize("a\nb\nc")).toBe("3 lines")
  expect(pastedSize("a".repeat(4200))).toBe("4,200 characters")
})

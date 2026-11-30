import { expect, test } from "vitest"
import { appendScrollback } from "./scrollback.ts"

test("a buffer within the limit is kept whole", () => {
  expect(appendScrollback("ab\n", "cd", 10)).toBe("ab\ncd")
})

test("a buffer over the limit is cut after a newline", () => {
  const trimmed = appendScrollback("aaaa\nbbbb\ncccc\n", "dddd\neeee\n", 20)
  expect(trimmed.startsWith("\n")).toBe(false)
  expect(trimmed.endsWith("eeee\n")).toBe(true)
  expect(trimmed.length).toBeLessThanOrEqual(20)
})

test("without a newline it never starts inside a surrogate pair", () => {
  const trimmed = appendScrollback("", "😀".repeat(20), 20)
  const code = trimmed.charCodeAt(0)
  expect(code >= 0xdc00 && code <= 0xdfff).toBe(false)
})

test("a flood whose only newline ends it keeps its last part and that line", () => {
  const trimmed = appendScrollback("", `${"x".repeat(100)}end\r\n`, 40)
  expect(trimmed.endsWith("end\r\n")).toBe(true)
  expect(trimmed.length).toBe(30)
})

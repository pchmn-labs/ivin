import { expect, test } from "vitest"
import { scrollback, trimScrollback } from "./scrollback.ts"

test("a buffer over the limit is cut after a newline", () => {
  const trimmed = trimScrollback("aaaa\nbbbb\ncccc\ndddd\neeee\n", 20)
  expect(trimmed.startsWith("\n")).toBe(false)
  expect(trimmed.endsWith("eeee\n")).toBe(true)
  expect(trimmed.length).toBeLessThanOrEqual(20)
})

test("without a newline it never starts inside a surrogate pair", () => {
  const trimmed = trimScrollback("😀".repeat(20), 20)
  const code = trimmed.charCodeAt(0)
  expect(code >= 0xdc00 && code <= 0xdfff).toBe(false)
})

test("a flood whose only newline ends it keeps its last part and that line", () => {
  const trimmed = trimScrollback(`${"x".repeat(100)}end\r\n`, 40)
  expect(trimmed.endsWith("end\r\n")).toBe(true)
  expect(trimmed.length).toBe(30)
})

test("chunks within the limit read back whole and in order", () => {
  const buffer = scrollback(10)
  buffer.append("ab\n")
  buffer.append("cd")
  expect(buffer.read()).toBe("ab\ncd")
})

test("many writes of non-Latin-1 output keep the last part within the limit", () => {
  const buffer = scrollback(1_000)
  for (let at = 0; at < 2_000; at++) buffer.append(`line ${at} → é😀\n`)
  const kept = buffer.read()
  expect(kept.length).toBeLessThanOrEqual(1_000)
  expect(kept.endsWith("line 1999 → é😀\n")).toBe(true)
  expect(kept.startsWith("line ")).toBe(true)
})

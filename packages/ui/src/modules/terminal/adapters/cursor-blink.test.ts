import { afterEach, expect, test, vi } from "vitest"
import { blinkUntilQuiet, CURSOR_BLINK_MS } from "./cursor-blink.ts"

afterEach(() => {
  vi.useRealTimers()
})

test("the cursor stops blinking once nothing happens for a while, and blinks again on the next activity", () => {
  vi.useFakeTimers()
  let blink = false
  const cursor = blinkUntilQuiet((value) => {
    blink = value
  })
  cursor.wake()
  expect(blink).toBe(true)
  vi.advanceTimersByTime(CURSOR_BLINK_MS - 1)
  cursor.wake()
  vi.advanceTimersByTime(CURSOR_BLINK_MS - 1)
  expect(blink).toBe(true)
  vi.advanceTimersByTime(1)
  expect(blink).toBe(false)
  cursor.wake()
  expect(blink).toBe(true)
  cursor.stop()
  vi.advanceTimersByTime(CURSOR_BLINK_MS)
  expect(blink).toBe(true)
})

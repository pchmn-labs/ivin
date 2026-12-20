import { expect, test } from "vitest"
import { timeUntilReset } from "./reset-time.ts"
import type { UsageMeter } from "@ivin/plugin-api/ui"

const meter = (reset: string, timeZone?: string): UsageMeter => ({
  label: "Current session",
  percent: 0,
  reset,
  timeZone,
})

test("the time left until a reset counts in days, hours and minutes, in the report's time zone", () => {
  const now = Date.parse("2026-12-02T15:36:00Z")
  expect(timeUntilReset(meter("resets Dec 2 at 7:49pm", "Europe/Paris"), now)).toBe("in 3h 13m")
  expect(timeUntilReset(meter("resets Dec 6 at 10pm", "Europe/Paris"), now)).toBe("in 4d 5h 24m")
  expect(timeUntilReset(meter("resets Dec 2 at 7pm", "Europe/Paris"), now)).toBe("in 2h 24m")
  expect(timeUntilReset(meter("resets 7:49pm", "America/New_York"), now)).toBe("in 9h 13m")
})

test("a reset in January read in December falls in the next year", () => {
  const now = Date.parse("2026-12-31T22:00:00Z")
  expect(timeUntilReset(meter("resets Jan 1 at 1am", "UTC"), now)).toBe("in 3h")
})

test("a reset that has passed or does not parse gives no time left", () => {
  const now = Date.parse("2026-12-03T00:00:00Z")
  expect(timeUntilReset(meter("resets Dec 2 at 7:49pm", "Europe/Paris"), now)).toBeUndefined()
  expect(timeUntilReset(meter("resets soon", "Europe/Paris"), now)).toBeUndefined()
})

test("a reset with no date that has passed today is tomorrow's", () => {
  const now = Date.parse("2026-12-02T23:00:00Z")
  expect(timeUntilReset(meter("resets 1am", "UTC"), now)).toBe("in 2h")
})

test("an unknown time zone falls back to this machine's", () => {
  const now = Date.now()
  expect(timeUntilReset(meter("resets Dec 2 at 7:49pm", "Nowhere/Land"), now)).toEqual(
    timeUntilReset(meter("resets Dec 2 at 7:49pm"), now),
  )
})

test("an Antigravity reset with a full date reads in this machine's time zone", () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const now = Date.parse("2026-12-20T12:00:00Z")
  expect(timeUntilReset(meter("resets 2026-12-21 01:35 CET"), now)).toEqual(
    timeUntilReset(meter("resets Dec 21 at 1:35am", zone), now),
  )
  expect(timeUntilReset(meter("resets 2026-12-19 01:35 CET"), now)).toBeUndefined()
})

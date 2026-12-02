import { expect, test } from "vitest"
import { parseUsageReport, timeUntilReset } from "./usage-report.ts"
import type { UsageMeter } from "./usage-report.ts"

const REPORT = `You are currently using your subscription to power your Claude Code usage

Current session: 9% used · resets Dec 2 at 2:29pm (Europe/Paris)
Current week (all models): 27% used · resets Dec 6 at 9:59pm (Europe/Paris)
Current week (Fable): 0% used · resets Dec 6 at 10pm (Europe/Paris)

What's contributing to your usage?
Approximate · sessions on this machine only · shares overlap

Last 24h · 2614 requests · 36 sessions
  95%  Check which models your subagents use
  Top skills: /implement 9%, /code-review 6%

Last 7d · 13471 requests · 188 sessions
  93%  Check which models your subagents use`

test("the usage report gives its meters, with the time zone apart from the reset", () => {
  expect(parseUsageReport(REPORT)?.meters).toEqual([
    {
      label: "Current session",
      percent: 9,
      reset: "resets Dec 2 at 2:29pm",
      timeZone: "Europe/Paris",
    },
    {
      label: "Current week · all models",
      percent: 27,
      reset: "resets Dec 6 at 9:59pm",
      timeZone: "Europe/Paris",
    },
    {
      label: "Current week · Fable",
      percent: 0,
      reset: "resets Dec 6 at 10pm",
      timeZone: "Europe/Paris",
    },
  ])
})

test("the usage report gives the tips and the tables of each period", () => {
  expect(parseUsageReport(REPORT)?.groups).toEqual([
    {
      title: "Last 24h · 2614 requests · 36 sessions",
      tips: [{ share: 95, text: "Check which models your subagents use" }],
      tables: [
        {
          title: "Skills",
          rows: [
            { name: "/implement", share: 9 },
            { name: "/code-review", share: 6 },
          ],
        },
      ],
      other: [],
    },
    {
      title: "Last 7d · 13471 requests · 188 sessions",
      tips: [{ share: 93, text: "Check which models your subagents use" }],
      tables: [],
      other: [],
    },
  ])
})

test("a line of a period that is neither a tip nor a table is kept as it is", () => {
  const report = parseUsageReport(
    "Current session: 1% used\nCurrent week: 2% used\nLast 24h · 1 requests\nTop skills: nothing here\nSomething else",
  )
  expect(report?.groups[0]?.other).toEqual(["Top skills: nothing here", "Something else"])
})

test("a text with no meter is not a usage report", () => {
  expect(parseUsageReport("Current plans are fine: 100% sure")).toBeNull()
  expect(parseUsageReport("Hello")).toBeNull()
})

test("a meter with no reset time still parses, and one meter alone is not a report", () => {
  expect(parseUsageReport("Current session: 40% used\nCurrent week: 5% used")?.meters).toEqual([
    { label: "Current session", percent: 40, reset: undefined, timeZone: undefined },
    { label: "Current week", percent: 5, reset: undefined, timeZone: undefined },
  ])
  expect(parseUsageReport("Current session: 40% used")).toBeNull()
})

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

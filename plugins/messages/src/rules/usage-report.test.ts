import { expect, test } from "vitest"
import { parseUsageReport } from "./usage-report.ts"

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

test("the usage report gives its meters, with the time zone and the parentheses dropped", () => {
  expect(parseUsageReport(REPORT)?.meters).toEqual([
    { label: "Current session", percent: 9, reset: "resets Dec 2 at 2:29pm" },
    { label: "Current week · all models", percent: 27, reset: "resets Dec 6 at 9:59pm" },
    { label: "Current week · Fable", percent: 0, reset: "resets Dec 6 at 10pm" },
  ])
})

test("the usage report gives the lines of each period", () => {
  expect(parseUsageReport(REPORT)?.groups).toEqual([
    {
      title: "Last 24h · 2614 requests · 36 sessions",
      lines: [
        "95%  Check which models your subagents use",
        "Top skills: /implement 9%, /code-review 6%",
      ],
    },
    {
      title: "Last 7d · 13471 requests · 188 sessions",
      lines: ["93%  Check which models your subagents use"],
    },
  ])
})

test("a text with no meter is not a usage report", () => {
  expect(parseUsageReport("Current plans are fine: 100% sure")).toBeNull()
  expect(parseUsageReport("Hello")).toBeNull()
})

test("a meter with no reset time still parses, and one meter alone is not a report", () => {
  expect(parseUsageReport("Current session: 40% used\nCurrent week: 5% used")?.meters).toEqual([
    { label: "Current session", percent: 40, reset: undefined },
    { label: "Current week", percent: 5, reset: undefined },
  ])
  expect(parseUsageReport("Current session: 40% used")).toBeNull()
})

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

test("a meter that gives the time spent in its period still parses, without that time", () => {
  const report =
    parseUsageReport(`Current session: 21% used · 1h 35m of 5h · resets Dec 16 at 2:30pm (Europe/Paris)
Current week (all models): 42% used · day 3 of 7 · resets Dec 20 at 10pm (Europe/Paris)`)
  expect(report?.meters).toEqual([
    {
      label: "Current session",
      percent: 21,
      reset: "resets Dec 16 at 2:30pm",
      timeZone: "Europe/Paris",
    },
    {
      label: "Current week · all models",
      percent: 42,
      reset: "resets Dec 20 at 10pm",
      timeZone: "Europe/Paris",
    },
  ])
})

const AGY_REPORT = `### Session
- Context: 52000 / 1048576 tokens (5%)
- Total tokens: 81234

### Quota
- **Gemini Models**
  - Weekly Limit Remaining: 82% (resets 2026-12-27 20:35 CET)
  - Five Hour Limit Remaining: 29% (resets 2026-12-21 01:35 CET)
- **Claude and GPT models**
  - Weekly Limit Remaining: 100%
  - Five Hour Limit Remaining: 100%`

test("Antigravity's usage gives the context, then each limit's used share under its model group", () => {
  expect(parseUsageReport(AGY_REPORT)).toEqual({
    meters: [
      {
        label: "Context",
        percent: 5,
        reset: undefined,
        timeZone: undefined,
        detail: "52,000 of 1,048,576 tokens · 81,234 in the session",
        conversation: true,
      },
      {
        label: "Weekly limit · Gemini Models",
        percent: 18,
        reset: "resets 2026-12-27 20:35 CET",
        timeZone: undefined,
      },
      {
        label: "Five hour limit · Gemini Models",
        percent: 71,
        reset: "resets 2026-12-21 01:35 CET",
        timeZone: undefined,
      },
      {
        label: "Weekly limit · Claude and GPT models",
        percent: 0,
        reset: undefined,
        timeZone: undefined,
      },
      {
        label: "Five hour limit · Claude and GPT models",
        percent: 0,
        reset: undefined,
        timeZone: undefined,
      },
    ],
    groups: [],
  })
})

test("one Antigravity limit alone, or limits quoted outside the Quota section, are not a usage report", () => {
  expect(parseUsageReport("### Quota\n- **Gemini**\n  - Weekly Limit Remaining: 82%")).toBeNull()
  expect(
    parseUsageReport("The API said:\n- Rate Limit Remaining: 40%\n- Search Limit Remaining: 10%"),
  ).toBeNull()
})

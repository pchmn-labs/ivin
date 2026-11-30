import { expect, test } from "vitest"
import { formatTokens, formatUsage, usageTooltipLines } from "./total-usage.ts"

const usage = {
  contextTokens: 51_200,
  contextSize: 200_000 as number | null,
  model: "claude-sonnet-5-5" as string | null,
  inputTokens: 1000,
  outputTokens: 340,
  cacheReadTokens: 60_000,
  cacheWriteTokens: 2500,
  costUsd: 1.234,
}

test("tokens under a thousand show as they are, above in thousands or millions with one decimal", () => {
  expect(formatTokens(842)).toBe("842")
  expect(formatTokens(51_234)).toBe("51.2k")
  expect(formatTokens(200_000)).toBe("200k")
  expect(formatTokens(999_990)).toBe("1M")
  expect(formatTokens(1_234_567)).toBe("1.2M")
})

test("the line reads tokens, their share of the context and the cost with two decimals", () => {
  expect(formatUsage(usage)).toBe("51.2k tokens (26%) • $1.23")
})

test("the line drops the share while the context size is unknown", () => {
  expect(formatUsage({ ...usage, contextTokens: 842, contextSize: null })).toBe(
    "842 tokens • $1.23",
  )
})

test("the tooltip gives the context against its size, the session's tokens, the cost and the model", () => {
  expect(usageTooltipLines(usage)).toEqual([
    "Context 51.2k / 200k (26%)",
    "Input 1k · Output 340",
    "Cache read 60k · Cache write 2.5k",
    "Cost $1.23",
    "claude-sonnet-5-5",
  ])
})

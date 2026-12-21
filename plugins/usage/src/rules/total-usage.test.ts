import { expect, test } from "vitest"
import type { SessionUsage } from "@ivin/plugin-api/ui"
import { formatUsage, usageTooltipLines } from "./total-usage.ts"

type Usage = NonNullable<SessionUsage>

const base: Usage = {
  contextTokens: 47_500,
  contextSize: 1_000_000,
  model: "gemini-4-neon",
  inputTokens: 50_000,
  outputTokens: 1_200,
  cacheReadTokens: 10_000,
  cacheWriteTokens: 0,
  costUsd: null,
}

test("formatUsage omits the cost when costUsd is null and includes it when present", () => {
  expect(formatUsage(base)).toBe("47.5k tokens (5%)")
  expect(formatUsage({ ...base, costUsd: 0 })).toBe("47.5k tokens (5%) • $0.00")
  expect(formatUsage({ ...base, costUsd: 0.42 })).toBe("47.5k tokens (5%) • $0.42")
})

test("usageTooltipLines omits the cost when null and drops the footer line when both cost and model are null", () => {
  expect(usageTooltipLines(base)).toEqual([
    "Context 47.5k / 1M (5%)",
    "Input 50k · Output 1.2k · Cache read 10k · Cache write 0",
    "gemini-4-neon",
  ])
  expect(usageTooltipLines({ ...base, model: null })).toEqual([
    "Context 47.5k / 1M (5%)",
    "Input 50k · Output 1.2k · Cache read 10k · Cache write 0",
  ])
  expect(usageTooltipLines({ ...base, costUsd: 0.42 })).toEqual([
    "Context 47.5k / 1M (5%)",
    "Input 50k · Output 1.2k · Cache read 10k · Cache write 0",
    "$0.42 · gemini-4-neon",
  ])
})

test("after a compaction with no size reported since, the usage says the context was compacted", () => {
  const compacted = { ...base, contextTokens: null, costUsd: 0.42 }
  expect(formatUsage(compacted)).toBe("Compacted • $0.42")
  expect(usageTooltipLines(compacted)[0]).toBe("Context compacted, size known after the next turn")
})

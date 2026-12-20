import type { SessionUsage } from "@ivin/plugin-api/ui"

type Usage = NonNullable<SessionUsage>

const trimmed = (value: number) => value.toFixed(1).replace(/\.0$/, "")

export const formatTokens = (tokens: number): string => {
  if (tokens < 1000) return String(tokens)
  const thousands = Number(trimmed(tokens / 1000))
  return thousands < 1000 ? `${trimmed(tokens / 1000)}k` : `${trimmed(tokens / 1_000_000)}M`
}

export const formatCost = (costUsd: number): string => `$${costUsd.toFixed(2)}`

export const contextShare = (usage: Usage): number | null =>
  usage.contextSize ? usage.contextTokens / usage.contextSize : null

export const formatUsage = (usage: Usage): string => {
  const share = contextShare(usage)
  const tokens =
    share === null
      ? `${formatTokens(usage.contextTokens)} tokens`
      : `${formatTokens(usage.contextTokens)} tokens (${Math.round(share * 100)}%)`
  return usage.costUsd === null ? tokens : `${tokens} • ${formatCost(usage.costUsd)}`
}

export const usageTooltipLines = (usage: Usage): string[] => {
  const share = contextShare(usage)
  const footer = [usage.costUsd === null ? null : formatCost(usage.costUsd), usage.model]
    .filter(Boolean)
    .join(" · ")
  return [
    share === null
      ? `Context ${formatTokens(usage.contextTokens)}`
      : `Context ${formatTokens(usage.contextTokens)} / ${formatTokens(usage.contextSize!)} (${Math.round(share * 100)}%)`,
    `Input ${formatTokens(usage.inputTokens)} · Output ${formatTokens(usage.outputTokens)} · Cache read ${formatTokens(usage.cacheReadTokens)} · Cache write ${formatTokens(usage.cacheWriteTokens)}`,
    ...(footer ? [footer] : []),
  ]
}

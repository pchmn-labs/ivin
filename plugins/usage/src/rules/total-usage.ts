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
  usage.contextSize && usage.contextTokens !== null ? usage.contextTokens / usage.contextSize : null

const contextText = (usage: Usage, share: number | null): string => {
  if (usage.contextTokens === null) return "Compacted"
  const tokens = `${formatTokens(usage.contextTokens)} tokens`
  return share === null ? tokens : `${tokens} (${Math.round(share * 100)}%)`
}

export const formatUsage = (usage: Usage): string => {
  const context = contextText(usage, contextShare(usage))
  return usage.costUsd === null ? context : `${context} • ${formatCost(usage.costUsd)}`
}

const contextLine = (usage: Usage, share: number | null): string => {
  if (usage.contextTokens === null) return "Context compacted, size known after the next turn"
  return share === null
    ? `Context ${formatTokens(usage.contextTokens)}`
    : `Context ${formatTokens(usage.contextTokens)} / ${formatTokens(usage.contextSize!)} (${Math.round(share * 100)}%)`
}

export const usageTooltipLines = (usage: Usage): string[] => {
  const footer = [usage.costUsd === null ? null : formatCost(usage.costUsd), usage.model]
    .filter(Boolean)
    .join(" · ")
  return [
    contextLine(usage, contextShare(usage)),
    `Input ${formatTokens(usage.inputTokens)} · Output ${formatTokens(usage.outputTokens)} · Cache read ${formatTokens(usage.cacheReadTokens)} · Cache write ${formatTokens(usage.cacheWriteTokens)}`,
    ...(footer ? [footer] : []),
  ]
}

import { Text, Tooltip, defineUi, useUsage } from "@ivin/plugin-api/ui"
import type { SlotProps } from "@ivin/plugin-api/ui"
import { contextShare, formatUsage, usageTooltipLines } from "./rules/total-usage.ts"

const RING_SIZE = 12
const RING_STROKE = 2
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

function Ring({ share }: { share: number }) {
  return (
    <svg
      width={RING_SIZE}
      height={RING_SIZE}
      viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
      aria-hidden="true"
      data-testid="usage-ring"
      data-share={share}
      style={{ flexShrink: 0, transform: "rotate(-90deg)" }}
    >
      <circle
        cx={RING_SIZE / 2}
        cy={RING_SIZE / 2}
        r={RING_RADIUS}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.25}
        strokeWidth={RING_STROKE}
      />
      <circle
        cx={RING_SIZE / 2}
        cy={RING_SIZE / 2}
        r={RING_RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth={RING_STROKE}
        strokeDasharray={RING_LENGTH}
        strokeDashoffset={RING_LENGTH * (1 - Math.min(share, 1))}
      />
    </svg>
  )
}

function UsageStatus({ sessionId }: SlotProps["composer.status"]) {
  const usage = useUsage(sessionId)
  if (usage === null) return null
  const share = contextShare(usage)
  return (
    <Tooltip
      content={usageTooltipLines(usage).map((line) => (
        <div key={line}>{line}</div>
      ))}
    >
      <span
        data-testid="usage-status"
        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
      >
        <Text size="sm" tone="muted" as="span">
          {share === null ? null : <Ring share={share} />}
        </Text>
        <Text size="sm" tone="muted">
          {formatUsage(usage)}
        </Text>
      </span>
    </Tooltip>
  )
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("composer.status", UsageStatus, { name: "status" })
})

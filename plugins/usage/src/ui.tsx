import { Text, Tooltip, defineUi, useUsage } from "@ivin/plugin-api/ui"
import type { SlotProps } from "@ivin/plugin-api/ui"
import { PrototypeAccountUsage } from "./prototype-account-usage.tsx"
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
      style={{ display: "block", flexShrink: 0, transform: "rotate(-90deg)" }}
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
      <Text size="xs" tone="muted" as="div" data-testid="usage-status">
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {share === null ? null : <Ring share={share} />}
          {formatUsage(usage)}
        </span>
      </Text>
    </Tooltip>
  )
}

export const activate = defineUi((ctx) => {
  // PROTOTYPE: restore `UsageStatus` once a variant is picked.
  void UsageStatus
  ctx.slots.add("composer.status", PrototypeAccountUsage, { name: "status" })
})

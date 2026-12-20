import { useEffect } from "react"
import {
  ErrorMessage,
  Icon,
  IconButton,
  Markdown,
  Stack,
  StatusPopover,
  Text,
  Tooltip,
  UsageReportCard,
  defineUi,
  parseUsageReport,
  useAccountUsage,
  useAgentCommands,
  useNow,
  useSession,
  useUsage,
  usageTone,
} from "@ivin/plugin-api/ui"
import type { Session, SlotProps } from "@ivin/plugin-api/ui"
import { keepLastRead, useLastRead } from "./last-read.ts"
import {
  type LastRead,
  fullestLimit,
  lastReadLines,
  offersAccountUsage,
} from "./rules/account-usage.ts"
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

function AccountUsagePanel({
  sessionId,
  harness,
}: {
  sessionId: string
  harness: Session["harness"]
}) {
  const { reading, refresh } = useAccountUsage(sessionId)
  const text = reading.kind === "read" ? reading.text : null
  const report = text === null ? null : parseUsageReport(text)
  useEffect(() => {
    if (report === null) return
    const lastRead = fullestLimit(report, Date.now())
    if (lastRead !== null) keepLastRead(harness, lastRead)
    // `text` stands for `report`, which is a new object on each render.
  }, [text, harness])
  return (
    <Stack gap={2}>
      <Stack direction="row" align="center" gap={1}>
        <div style={{ flex: 1 }}>
          <Text size="sm" weight="medium">
            Account usage
          </Text>
        </div>
        <IconButton
          icon="restart"
          label="Read again"
          size="sm"
          onClick={refresh}
          disabled={reading.kind === "loading"}
        />
      </Stack>
      {reading.kind === "loading" ? (
        <Stack direction="row" gap={2} align="center">
          <Icon name="loader" size={14} />
          <Text size="sm" tone="muted" shimmer>
            Reading the usage…
          </Text>
        </Stack>
      ) : reading.kind === "failed" ? (
        <ErrorMessage
          message={reading.failure.text}
          {...(reading.failure.retryable && { onRetry: refresh })}
        />
      ) : report !== null ? (
        <UsageReportCard report={{ ...report, groups: [] }} sessionId={sessionId} />
      ) : (
        <Markdown text={reading.text} sessionId={sessionId} />
      )}
    </Stack>
  )
}

function LastReadTooltip({ lastRead }: { lastRead: LastRead }) {
  const now = useNow(30_000)
  return lastReadLines(lastRead, now).map((line) => <div key={line}>{line}</div>)
}

function AccountUsage({ sessionId }: SlotProps["composer.status"]) {
  const session = useSession(sessionId)
  const { listing } = useAgentCommands(sessionId)
  const lastRead = useLastRead(session?.harness)
  if (!session || !offersAccountUsage(listing)) return null
  const tone = lastRead === null ? undefined : usageTone(lastRead.percent)
  return (
    <StatusPopover
      label="Account usage"
      icon="clock"
      text={lastRead === null ? "Usage" : `${lastRead.percent}%`}
      {...(tone !== undefined && { tone })}
      tooltip={lastRead === null ? "Account usage" : <LastReadTooltip lastRead={lastRead} />}
      data-testid="account-usage"
    >
      <AccountUsagePanel sessionId={sessionId} harness={session.harness} />
    </StatusPopover>
  )
}

function ComposerStatus(props: SlotProps["composer.status"]) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <UsageStatus {...props} />
      <AccountUsage {...props} />
    </div>
  )
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("composer.status", ComposerStatus, { name: "status" })
})

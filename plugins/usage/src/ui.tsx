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
import { type LastReport, keepLastRead, useLastReport } from "./last-read.ts"
import { fullestLimit, lastReadLines, offersAccountUsage } from "./rules/account-usage.ts"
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
  lastReport,
}: {
  sessionId: string
  harness: Session["harness"]
  lastReport: LastReport | null
}) {
  const { reading, refresh } = useAccountUsage(sessionId)
  const text = reading.kind === "read" ? reading.text : null
  const report = text === null ? null : parseUsageReport(text)
  useEffect(() => {
    if (text === null || report === null || fullestLimit(report) === undefined) return
    keepLastRead(harness, { text, readAt: Date.now() })
    // `text` stands for `report`, which is a new object on each render.
  }, [text, harness])
  const loading = reading.kind === "loading"
  return (
    <Stack gap={2}>
      <Stack direction="row" align="center" gap={1}>
        <div style={{ flex: 1 }}>
          <Text size="sm" weight="medium">
            Account usage
          </Text>
        </div>
        <IconButton
          icon={loading ? "loader" : "restart"}
          label={loading ? "Reading the usage…" : "Read again"}
          size="sm"
          onClick={refresh}
          disabled={loading}
        />
      </Stack>
      {loading && lastReport !== null ? (
        <UsageReportCard report={{ ...lastReport.report, groups: [] }} sessionId={sessionId} />
      ) : loading ? (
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

function LastReadTooltip({ lastReport }: { lastReport: LastReport }) {
  const now = useNow(30_000)
  return lastReadLines(lastReport.limit, lastReport.readAt, now).map((line) => (
    <div key={line}>{line}</div>
  ))
}

function AccountUsage({ sessionId }: SlotProps["composer.status"]) {
  const session = useSession(sessionId)
  const { listing } = useAgentCommands(sessionId)
  const lastReport = useLastReport(session?.harness)
  if (!session || !offersAccountUsage(listing)) return null
  const percent = lastReport?.limit.percent
  const tone = percent === undefined ? undefined : usageTone(percent)
  return (
    <StatusPopover
      label="Account usage"
      icon="chart-pie-slice"
      text={percent === undefined ? "Usage" : `${percent}%`}
      {...(tone !== undefined && { tone })}
      tooltip={lastReport === null ? "Account usage" : <LastReadTooltip lastReport={lastReport} />}
      data-testid="account-usage"
    >
      <AccountUsagePanel sessionId={sessionId} harness={session.harness} lastReport={lastReport} />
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

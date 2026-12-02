import { lazy } from "react"
import {
  Block,
  Disclosure,
  Icon,
  Markdown,
  MessageImages,
  MessageText,
  Meter,
  Stack,
  Text,
  defineUi,
} from "@ivin/plugin-api/ui"
import type {
  CompactionItem,
  RunOptionItem,
  SlotProps,
  WorkingFolderItem,
} from "@ivin/plugin-api/ui"
import { parseUsageReport } from "./rules/usage-report.ts"
import type { UsageReport } from "./rules/usage-report.ts"

const PastedTextView = lazy(() =>
  import("./ui/pasted-text-view.tsx").then((m) => ({ default: m.PastedTextView })),
)

const unignoredWorktrees =
  ".worktrees/ is not ignored by git, so the checkout lists it as untracked. Add .worktrees/ to .gitignore."

const workingFolderLabel = (item: WorkingFolderItem) => {
  if (item.cause === "creation") return "Started in a new worktree on"
  if (item.cause === "choice") return "Started in the worktree on"
  if (item.cause === "branch_picker") return "Switched to"
  if (item.cause === "pick" && !item.inWorktree) return "Moved to the checkout on"
  return item.inWorktree ? "Moved to the worktree on" : "Back in the checkout on"
}

const RUN_OPTION_LABELS: Record<RunOptionItem["option"], string> = {
  model: "Model",
  effort: "Effort",
  permissionMode: "Permissions",
}

const tokens = (count: number) =>
  count < 1000
    ? String(count)
    : count < 999_950
      ? `${(count / 1000).toFixed(1)}k`
      : `${(count / 1_000_000).toFixed(1)}M`

function Compaction({ item }: { item: CompactionItem }) {
  const failed = item.status === "failed"
  const icon = item.status === "running" ? "loader" : failed ? "circle-alert" : "check"
  return (
    <Text as="div" size="md" tone={failed ? "danger" : "faint"}>
      <Stack direction="row" gap={1} align="center">
        <Icon name={icon} size={12} />
        {item.status === "running" ? (
          <Text as="span" size="md" tone="faint" shimmer>
            Compacting conversation…
          </Text>
        ) : failed ? (
          <span>{item.reason ?? "Compaction stopped"}</span>
        ) : (
          <span>
            {item.auto ? "Compacted automatically" : "Conversation compacted"}
            {item.beforeTokens !== null && item.afterTokens !== null && (
              <>
                {" · "}
                <Text as="span" size="md">
                  {tokens(item.beforeTokens)}
                </Text>
                {" → "}
                <Text as="span" size="md">
                  {tokens(item.afterTokens)}
                </Text>
                {" tokens"}
              </>
            )}
          </span>
        )}
      </Stack>
    </Text>
  )
}

function UsageReportView({ report }: { report: UsageReport }) {
  return (
    <Stack gap={2} data-testid="usage-report">
      {report.meters.map((meter) => (
        <Meter
          key={meter.label}
          label={meter.label}
          value={meter.percent}
          valueLabel={`${meter.percent}%`}
          {...(meter.reset !== undefined && { detail: meter.reset })}
        />
      ))}
      {report.groups.length > 0 && (
        <Disclosure
          summary={
            <Text size="sm" tone="faint">
              What's contributing
            </Text>
          }
        >
          <Stack gap={3}>
            {report.groups.map((group) => (
              <Stack gap={1} key={group.title}>
                <Text size="sm" tone="muted">
                  {group.title}
                </Text>
                {group.lines.map((line, index) => (
                  <Text size="sm" tone="faint" key={`${index}:${line}`}>
                    {line}
                  </Text>
                ))}
              </Stack>
            ))}
          </Stack>
        </Disclosure>
      )}
    </Stack>
  )
}

function Message({ item, sessionId }: SlotProps["transcript.message"]) {
  // Thinking stays in the transcript data but is not shown, as in the agent CLIs.
  if (item.type === "thinking") return null
  if (item.type === "interruption") {
    return (
      <Text as="p" size="sm" tone="faint" italic>
        Interrupted
      </Text>
    )
  }
  if (item.type === "compaction") return <Compaction item={item} />
  if (item.type === "working_folder") {
    return (
      <Stack gap={1}>
        <Disclosure
          variant="row"
          data-testid="working-folder"
          lead={<Icon name={item.inWorktree ? "worktree" : "folder"} size={14} />}
          summary={
            <Stack direction="row" gap={1} align="center">
              <Text size="sm" tone="muted">
                {workingFolderLabel(item)}
              </Text>
              <Text size="sm" mono>
                {item.branch}
              </Text>
            </Stack>
          }
        >
          <Stack>
            <Text size="xs" tone="faint" mono>
              {item.path}
            </Text>
          </Stack>
        </Disclosure>
        {!item.worktreesIgnored && (
          <Text size="xs" tone="faint">
            {unignoredWorktrees}
          </Text>
        )}
      </Stack>
    )
  }
  if (item.type === "run_option") {
    return (
      <Stack direction="row" gap={1} align="center">
        <Text size="sm" tone="faint">
          {RUN_OPTION_LABELS[item.option]}
        </Text>
        <Text size="sm" tone="muted">
          {item.fromName}
        </Text>
        <Icon name="arrow-right" size={12} label="to" />
        <Text size="sm" tone="muted">
          {item.toName}
        </Text>
      </Stack>
    )
  }
  if (item.type === "task_stop") {
    return (
      <Stack direction="row" gap={1} align="center">
        <Text size="sm" tone="faint">
          Stopped
        </Text>
        <Text size="sm" tone="muted" truncate>
          {item.description}
        </Text>
      </Stack>
    )
  }
  if (item.type === "error") {
    return (
      <Block tone="danger" role="alert">
        <Text weight="medium" tone="danger">
          Error:
        </Text>{" "}
        <Text tone="danger">{item.message}</Text>
      </Block>
    )
  }
  if (item.role === "user") {
    return (
      <Block tone="bubble">
        <MessageImages sessionId={sessionId} images={item.images} />
        <MessageText sessionId={sessionId} text={item.text} images={item.images} />
      </Block>
    )
  }
  const usage = item.parentToolCallId === undefined ? parseUsageReport(item.text) : null
  if (usage !== null) return <UsageReportView report={usage} />
  return <Markdown text={item.text} sessionId={sessionId} />
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("transcript.message", Message, { name: "default" })
  ctx.views.register("pasted-text", { component: PastedTextView })
})

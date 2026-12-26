import { lazy } from "react"
import {
  Block,
  DrawingView,
  Disclosure,
  Icon,
  Markdown,
  MessageImages,
  MessageText,
  Stack,
  Text,
  UsageReportCard,
  defineUi,
  parseUsageReport,
} from "@ivin/plugin-api/ui"
import type {
  CompactionItem,
  RunOptionItem,
  SlotProps,
  WorkingFolderItem,
} from "@ivin/plugin-api/ui"

import { SenderLine } from "./ui/sender-line.tsx"
import { SessionExchange } from "./ui/session-exchange.tsx"
import { peerTitleOf } from "./ui/conversation-focus.ts"

const PastedTextView = lazy(() =>
  import("./ui/pasted-text-view.tsx").then((m) => ({ default: m.PastedTextView })),
)

const SessionConversationView = lazy(() =>
  import("./ui/session-conversation-view.tsx").then((m) => ({
    default: m.SessionConversationView,
  })),
)

const unignoredWorktrees =
  ".worktrees/ is not ignored by git, so the checkout lists it as untracked. Add .worktrees/ to .gitignore."

const workingFolderLabel = (item: WorkingFolderItem) => {
  if (item.cause === "creation") return "Started in a new worktree on"
  if (item.cause === "choice") return "Started in the worktree on"
  if (item.cause === "branch_picker") return "Switched to"
  if (item.cause === "new_conversation") return "Continued in a new agent conversation on"
  if (item.cause === "new_conversation_without_history")
    return "Started a new agent conversation, without the earlier messages, on"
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
  const icon = item.status === "running" ? "loader" : failed ? "circle-info" : "check"
  return (
    <Text as="div" size="md" tone="faint">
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

function Message({ item, sessionId }: SlotProps["transcript.message"]) {
  // A turn's steps draw thinking themselves.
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
            {item.cause === "new_conversation" && (
              <Text size="xs" tone="faint">
                The agent cannot resume a conversation in another folder, so a new one got the
                earlier messages.
              </Text>
            )}
            {item.cause === "new_conversation_without_history" && (
              <Text size="xs" tone="faint">
                The agent cannot resume a conversation in another folder, and the earlier messages
                could not be carried over to the new one.
              </Text>
            )}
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
  if (item.type === "drawing") return <DrawingView drawing={item.drawing} />
  if (item.role === "user") {
    const bubble = (
      <Block tone="bubble">
        <MessageImages sessionId={sessionId} images={item.images} />
        <MessageText sessionId={sessionId} itemId={item.id} text={item.text} images={item.images} />
      </Block>
    )
    if (item.sender === undefined) return bubble
    return (
      <Stack gap={1} align={item.steer ? "start" : "end"}>
        <SenderLine sender={item.sender} />
        {bubble}
      </Stack>
    )
  }
  const usage = item.parentToolCallId === undefined ? parseUsageReport(item.text) : null
  if (usage !== null)
    return <UsageReportCard report={usage} sessionId={sessionId} data-testid="usage-report" />
  return <Markdown text={item.text} sessionId={sessionId} />
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("transcript.message", Message, { name: "default" })
  ctx.slots.add("transcript.sessionExchange", SessionExchange, { name: "exchange" })
  ctx.views.register("pasted-text", { component: PastedTextView })
  ctx.views.register("session-conversation", {
    component: SessionConversationView,
    title: ({ peerId }) => peerTitleOf(typeof peerId === "string" ? peerId : ""),
  })
})

import {
  Block,
  CodeBlock,
  Disclosure,
  Icon,
  Markdown,
  MessageImages,
  MessageText,
  Stack,
  Text,
  defineUi,
} from "@ivin/plugin-api/ui"
import type { RunOptionItem, SlotProps, ViewProps, WorkingFolderItem } from "@ivin/plugin-api/ui"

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
  return <Markdown text={item.text} sessionId={sessionId} />
}

function PastedTextView({ params }: ViewProps) {
  const text = typeof params.text === "string" ? params.text : ""
  const lines = text.replace(/\n$/, "").split("\n").length
  return (
    <Stack gap={2}>
      <Text size="sm" tone="faint">
        {lines > 1
          ? `${lines.toLocaleString("en-US")} lines`
          : `${text.length.toLocaleString("en-US")} characters`}
      </Text>
      <CodeBlock text={text} unbounded />
    </Stack>
  )
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("transcript.message", Message, { name: "default" })
  ctx.views.register("pasted-text", { component: PastedTextView })
})

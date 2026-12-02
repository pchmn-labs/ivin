import { lazy, useMemo, type ReactNode } from "react"
import {
  Button,
  ChangeChip,
  CodeBlock,
  DiffText,
  Disclosure,
  FilePath,
  Icon,
  Stack,
  TaskRun,
  Text,
  defineUi,
  useOpenView,
  useTask,
} from "@ivin/plugin-api/ui"
import type { SlotProps, ToolCallItem } from "@ivin/plugin-api/ui"
import { outsideDiffTitle } from "./rules/outside-diff-params.ts"
import { taskIcon, taskTitle } from "./rules/task-params.ts"
import { filePathArgument, mainArgument, prettyInput } from "./rules/tool-output.ts"
import { toolIcon } from "./rules/tool-icon.ts"
import { fileChangeOf, type FileChange } from "./rules/file-changes.ts"
import { TurnEnd } from "./ui/turn-end.tsx"

const chipOf = (change: FileChange) => ({
  added: change.added,
  removed: change.removed,
  hunks: change.hunks,
  created: change.created,
})

function ToolHeader({
  item,
  main,
  sessionId,
  action,
  change = null,
}: {
  item: ToolCallItem
  main: string | null
  sessionId: string
  action?: ReactNode
  change?: FileChange | null
}) {
  const path = filePathArgument(item.name, item.input)
  return (
    <Stack as="span" direction="row" gap={2} align="center" grow>
      <Icon name={toolIcon(item.kind)} size={12} />
      <Text tone="faint">{item.name}</Text>
      <Stack as="span" grow>
        <Text size="sm" tone="faint" mono truncate>
          {path === null ? (
            (main ?? "")
          ) : change === null ? (
            <FilePath sessionId={sessionId} path={path} />
          ) : (
            <ChangeChip sessionId={sessionId} path={path} {...chipOf(change)} />
          )}
        </Text>
      </Stack>
      {action}
      {item.status === "error" && (
        <Text size="sm" tone="danger" data-testid="tool-status">
          failed
        </Text>
      )}
    </Stack>
  )
}

function AgentCall({ item, sessionId }: SlotProps["transcript.toolCall"]) {
  const run = useTask(sessionId, item.toolCallId)
  const openView = useOpenView()
  if (run === undefined) return <PlainToolCall item={item} sessionId={sessionId} />
  const main = mainArgument(item.name, item.input)
  const details = (
    <Button
      variant="ghost"
      size="sm"
      data-testid="agent-details"
      onClick={() =>
        void openView(sessionId, "tool-calls/task", {
          taskId: run.taskId,
          kind: run.kind,
          description: main ?? item.name,
        })
      }
    >
      Details
    </Button>
  )
  return (
    <Disclosure
      variant="row"
      data-testid="tool-output"
      summary={<ToolHeader item={item} main={main} sessionId={sessionId} action={details} />}
    >
      <Stack gap={2}>
        <TaskRun sessionId={sessionId} taskId={run.taskId} preview />
        {item.output ? <CodeBlock text={item.output} /> : null}
      </Stack>
    </Disclosure>
  )
}

function ToolCall(props: SlotProps["transcript.toolCall"]) {
  return props.item.kind === "agent" ? <AgentCall {...props} /> : <PlainToolCall {...props} />
}

function PlainToolCall({ item, sessionId }: SlotProps["transcript.toolCall"]) {
  const main = mainArgument(item.name, item.input)
  const change = useMemo(() => fileChangeOf(item), [item])
  const showInput = main === null && item.input !== undefined
  const header = <ToolHeader item={item} main={main} sessionId={sessionId} change={change} />
  // A successful skill call outputs only "Launching skill: <name>", already on the row.
  const quietSkill = item.kind === "skill" && item.status !== "error"
  if ((item.output === null || quietSkill) && !showInput && change === null) return header
  return (
    <Disclosure variant="row" data-testid="tool-output" summary={header}>
      <Stack gap={2}>
        {change !== null && <DiffText hunks={change.hunks} />}
        {showInput && <CodeBlock text={prettyInput(item.input)} />}
        {item.output !== null && <CodeBlock text={item.output} />}
      </Stack>
    </Disclosure>
  )
}

const TaskView = lazy(() => import("./ui/task-view.tsx").then((m) => ({ default: m.TaskView })))

const OutsideDiffView = lazy(() =>
  import("./ui/outside-diff-view.tsx").then((m) => ({ default: m.OutsideDiffView })),
)

export const activate = defineUi((ctx) => {
  ctx.slots.add("transcript.toolCall", ToolCall, { name: "default" })
  ctx.slots.add("transcript.turnEnd", TurnEnd, { name: "changed-files" })
  ctx.views.register("task", {
    component: TaskView,
    title: taskTitle,
    icon: (params) => <Icon name={taskIcon(params)} size={14} />,
  })
  ctx.views.register("outside-diff", {
    component: OutsideDiffView,
    title: outsideDiffTitle,
    icon: () => <Icon name="file" size={14} />,
  })
})

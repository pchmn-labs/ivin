import { lazy, useMemo, useRef, type ReactNode } from "react"
import {
  Button,
  ChangeChip,
  CodeBlock,
  DiffText,
  Disclosure,
  ErrorMessage,
  FilePath,
  Icon,
  Stack,
  TaskRun,
  Text,
  defineUi,
  useAgentToolLabel,
  useOpenView,
  useReadToolCall,
  useTask,
} from "@ivin/plugin-api/ui"
import type { ChangeHunks, SlotProps, ToolCallItem } from "@ivin/plugin-api/ui"
import { outsideDiffTitle } from "./rules/outside-diff-params.ts"
import { taskIcon, taskTitle } from "./rules/task-params.ts"
import { filePathArgument, mainArgument, prettyInput } from "./rules/tool-output.ts"
import { toolIcon } from "./rules/tool-icon.ts"
import { toolCallShortened } from "./rules/tool-call-shortened.ts"
import { wholeToolCall } from "./rules/whole-tool-call.ts"
import { fileChangeHunksOf, fileChangeOf, type FileChange } from "./rules/file-changes.ts"
import { useFullToolCall } from "./hooks/use-full-tool-call.ts"
import { TurnEnd } from "./ui/turn-end.tsx"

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
  const described = useAgentToolLabel(item)
  const readToolCall = useReadToolCall()
  const readRef = useRef(readToolCall)
  readRef.current = readToolCall
  const hunks = useMemo<ChangeHunks | null>(
    () =>
      change === null
        ? null
        : () => {
            if (!toolCallShortened(item)) return fileChangeHunksOf(item) ?? []
            return wholeToolCall(
              (sessionId, itemId) => readRef.current(sessionId, itemId),
              sessionId,
              item,
            ).then((full) => fileChangeHunksOf(full) ?? [])
          },
    [change, item, sessionId],
  )
  return (
    <Stack as="span" direction="row" gap={2} align="center" grow>
      <Icon name={described?.icon ?? toolIcon(item.kind)} size={12} />
      {described === null && <Text tone="faint">{item.name}</Text>}
      <Stack as="span" grow>
        {described !== null ? (
          <Text tone="faint" truncate>
            {described.label}
          </Text>
        ) : (
          <Text size="sm" tone="faint" mono truncate>
            {path === null ? (
              (main ?? "")
            ) : change === null ? (
              <FilePath sessionId={sessionId} path={path} />
            ) : (
              <ChangeChip
                sessionId={sessionId}
                path={path}
                added={change.added}
                removed={change.removed}
                hunks={hunks ?? []}
                created={change.created}
              />
            )}
          </Text>
        )}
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

function AgentCallBody({
  item,
  sessionId,
  run,
}: {
  item: ToolCallItem
  sessionId: string
  run: NonNullable<ReturnType<typeof useTask>>
}) {
  const { item: full, loading, failure, retry } = useFullToolCall(sessionId, item)
  return (
    <Stack gap={2}>
      <TaskRun sessionId={sessionId} taskId={run.taskId} preview />
      {failure !== null ? (
        <ErrorMessage message={failure.text} {...(failure.retryable && { onRetry: retry })} />
      ) : loading || full === undefined ? (
        <Text size="sm" tone="muted">
          Loading…
        </Text>
      ) : full.output ? (
        <CodeBlock text={full.output} />
      ) : null}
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
      size="xs"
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
      <AgentCallBody item={item} sessionId={sessionId} run={run} />
    </Disclosure>
  )
}

function ToolCall(props: SlotProps["transcript.toolCall"]) {
  return props.item.kind === "agent" ? <AgentCall {...props} /> : <PlainToolCall {...props} />
}

function PlainToolCallBody({ item, sessionId }: { item: ToolCallItem; sessionId: string }) {
  const { item: full, loading, failure, retry } = useFullToolCall(sessionId, item)
  if (failure !== null)
    return <ErrorMessage message={failure.text} {...(failure.retryable && { onRetry: retry })} />
  if (loading || full === undefined)
    return (
      <Text size="sm" tone="muted">
        Loading…
      </Text>
    )
  const hunks = fileChangeHunksOf(full)
  const main = mainArgument(full.name, full.input)
  const shortenedMain = main !== null && mainArgument(item.name, item.input) !== main ? main : null
  const showInput = main === null && full.input !== undefined
  return (
    <>
      {hunks !== null && <DiffText hunks={hunks} />}
      {showInput && <CodeBlock text={prettyInput(full.input)} />}
      {shortenedMain !== null && <CodeBlock text={shortenedMain} />}
      {full.output !== null && <CodeBlock text={full.output} />}
    </>
  )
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
        <PlainToolCallBody item={item} sessionId={sessionId} />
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

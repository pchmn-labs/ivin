import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { BackgroundTask } from "@ivin/contracts/session"
import { DateTime, Exit } from "effect"
import { useContext, useState } from "react"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { Button, Icon } from "@ivin/kit"
import { foldOf, setFoldAtom } from "../atoms/folds.ts"
import { backgroundTasksOf, openSessionOf } from "../../session/atoms/open-sessions.ts"
import { stopTaskAtom } from "../../session/atoms/stop-task.ts"
import { TASK_VIEW, taskShownOf, tasksOf, taskStepsOf } from "../atoms/background-tasks.ts"
import { runOpenView } from "../../view/atoms/open-view.ts"
import { openViewFailure } from "../../tab/rules/sub-view-failure.ts"
import { runningTasks, type TaskItem } from "../rules/background-tasks.ts"
import { isTodoCall } from "../rules/todo-outline.ts"
import { AgentRun, CommandOutput } from "./task-run.tsx"
import { ElapsedClock, LiveDot } from "./turn-work.tsx"
import "../../../core/components/action-sheet/action-sheet.css"
import "./background-tasks-sheet.css"

const FOLD_KEY = "background-tasks"
const ROW_PREVIEW_LINES = 5

const taskIcon = (kind: BackgroundTask["kind"]) => (kind === "agent" ? "robot" : "terminal")

// What a task has done so far: a subagent's tool calls and failures, how long a command runs.
function TaskMeta({ sessionId, task }: { sessionId: string; task: TaskItem }) {
  const steps = useAtomValue(taskStepsOf(sessionId)(task.toolCallId))
  if (task.kind === "command") {
    return (
      <span className="iv-task-meta" data-testid="task-meta">
        {task.status === "running" ? (
          <>
            running <ElapsedClock since={task.at} />
          </>
        ) : (
          task.status
        )}
      </span>
    )
  }
  const calls = steps.flatMap((item) =>
    item.type === "tool_call" && !isTodoCall(item) ? [item] : [],
  )
  const failed = calls.filter((call) => call.status === "error").length
  return (
    <span className="iv-task-meta" data-testid="task-meta">
      {calls.length} {calls.length === 1 ? "tool call" : "tool calls"}
      {failed > 0 && <span className="iv-turn__failed"> · {failed} failed</span>}
    </span>
  )
}

function TaskRow({
  sessionId,
  task,
  stopping,
  onStop,
}: {
  sessionId: string
  task: TaskItem
  stopping: boolean
  onStop: () => void
}) {
  const setFold = useAtomSet(setFoldAtom)
  const key = useFoldKey(sessionId, `task:${task.taskId}`)
  const open = useAtomValue(foldOf(sessionId)(key)) ?? false
  const active = useAtomValue(taskShownOf(sessionId)(task.taskId))
  const registry = useContext(RegistryContext)
  const openDetails = async () => {
    const failure = await runOpenView(
      registry,
      {
        sessionId,
        view: TASK_VIEW,
        params: { taskId: task.taskId, kind: task.kind, description: task.description },
      },
      (error) => openViewFailure(error, TASK_VIEW),
    )
    if (failure !== undefined) notify({ message: failure.text })
  }
  return (
    <div className="iv-task" data-active={active || undefined} data-testid="background-task">
      <div className="iv-task__row">
        <button
          type="button"
          className="iv-task__toggle"
          aria-expanded={open}
          aria-label={task.description}
          onClick={() => setFold({ sessionId, key, open: !open })}
        />
        <Icon name={taskIcon(task.kind)} size={14} />
        <span className="iv-task__name" title={task.description}>
          {task.description}
        </span>
        <span className="iv-task__actions">
          <Button
            variant="ghost"
            size="xs"
            data-testid="task-details"
            onClick={() => void openDetails()}
          >
            {task.kind === "agent" ? "Details" : "Output"}
          </Button>
          {!stopping && (
            <Button
              variant="danger"
              size="xs"
              data-testid="task-stop"
              aria-label={`Stop ${task.description}`}
              onClick={onStop}
            >
              Stop
            </Button>
          )}
        </span>
        {stopping && (
          <span className="iv-task__stopping" data-testid="task-stopping">
            Stopping…
          </span>
        )}
        <span className="iv-task__spacer" />
        <TaskMeta sessionId={sessionId} task={task} />
        <span className="iv-task__chevron" data-open={open || undefined}>
          <Icon name="chevron-right" size={12} />
        </span>
      </div>
      {open && (
        <div className="iv-task__peek">
          {task.kind === "agent" ? (
            <AgentRun sessionId={sessionId} task={task} preview />
          ) : (
            <CommandOutput sessionId={sessionId} task={task} tail={ROW_PREVIEW_LINES} />
          )}
        </div>
      )}
    </div>
  )
}

export function BackgroundTasksSheet({ sessionId }: { sessionId: string }) {
  const tasks = useAtomValue(backgroundTasksOf(sessionId)) ?? []
  return tasks.length === 0 ? null : <Sheet key={sessionId} sessionId={sessionId} tasks={tasks} />
}

// Each wait has folds of its own, closed at first: the approval or the question gets the room.
const useFoldKey = (sessionId: string, key: string) => {
  const session = useAtomValue(openSessionOf(sessionId))
  return session?.status === "waiting"
    ? `${key}:waiting:${DateTime.toEpochMillis(session.statusChangedAt)}`
    : key
}

function Sheet({ sessionId, tasks }: { sessionId: string; tasks: ReadonlyArray<BackgroundTask> }) {
  const setFold = useAtomSet(setFoldAtom)
  const items = useAtomValue(tasksOf(sessionId))
  const key = useFoldKey(sessionId, FOLD_KEY)
  const open = useAtomValue(foldOf(sessionId)(key)) ?? false
  const running = runningTasks(sessionId, tasks, items)
  const stopTask = useAtomSet(stopTaskAtom, { mode: "promiseExit" })
  // Held here, not in the row, which folding the list unmounts.
  const [stopping, setStopping] = useState<ReadonlySet<string>>(new Set())
  const stop = async ({ taskId, description }: TaskItem) => {
    setStopping((ids) => new Set(ids).add(taskId))
    const exit = await stopTask({ sessionId, taskId })
    if (Exit.isSuccess(exit)) return
    setStopping((ids) => new Set([...ids].filter((id) => id !== taskId)))
    notify({ message: `Could not stop “${description}”.` })
  }
  const label = `${tasks.length} background ${tasks.length === 1 ? "task" : "tasks"}`

  return (
    <div
      className="iv-action-sheet iv-tasks-sheet"
      data-tone="neutral"
      role="group"
      aria-label={label}
      data-testid="background-tasks-sheet"
    >
      <button
        type="button"
        className="iv-tasks-sheet__line"
        aria-expanded={open}
        data-testid="background-line"
        onClick={() => setFold({ sessionId, key, open: !open })}
      >
        <span className="iv-tasks-sheet__dot">
          <LiveDot quiet />
        </span>
        {label}
        <span className="iv-tasks-sheet__chevron" data-open={open || undefined}>
          <Icon name="chevron-right" size={12} />
        </span>
      </button>
      {open && (
        <div className="iv-tasks-sheet__list">
          {running.map((task) => (
            <TaskRow
              key={task.taskId}
              sessionId={sessionId}
              task={task}
              stopping={stopping.has(task.taskId)}
              onStop={() => void stop(task)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { BackgroundTask } from "@ivin/contracts/session"
import { Exit } from "effect"
import { useContext, useRef, useState } from "react"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { Button, Icon } from "@ivin/kit"
import { foldOf, setFoldAtom } from "../atoms/folds.ts"
import { stopTaskAtom } from "../../session/atoms/stop-task.ts"
import { TASK_VIEW, taskShownOf, tasksOf, taskStepsOf } from "../atoms/background-tasks.ts"
import { runOpenView } from "../../view/atoms/open-view.ts"
import { openViewFailure } from "../../tab/rules/sub-view-failure.ts"
import { runningTasks, type TaskItem } from "../rules/background-tasks.ts"
import { isTodoCall } from "../rules/todo-outline.ts"
import { AgentRun, CommandOutput } from "./task-run.tsx"
import { ElapsedClock, LiveDot } from "./turn-work.tsx"
import "./background-fold.css"

const FOLD_KEY = "background-tasks"
const ROW_PREVIEW_LINES = 5

export const taskIcon = (kind: BackgroundTask["kind"]) => (kind === "agent" ? "robot" : "terminal")

// What a task has done so far: a subagent's tool calls and failures, how long a command runs.
export function TaskMeta({ sessionId, task }: { sessionId: string; task: TaskItem }) {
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

function TaskRow({ sessionId, task }: { sessionId: string; task: TaskItem }) {
  const setFold = useAtomSet(setFoldAtom)
  const key = `task:${task.taskId}`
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
  const stopTask = useAtomSet(stopTaskAtom, { mode: "promiseExit" })
  const [stopping, setStopping] = useState(false)
  const stop = async () => {
    setStopping(true)
    const exit = await stopTask({ sessionId, taskId: task.taskId })
    if (Exit.isSuccess(exit)) return
    setStopping(false)
    notify({ message: `Could not stop “${task.description}”.` })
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
        <span className="iv-task__name">{task.description}</span>
        <span className="iv-task__actions">
          <Button
            variant="ghost"
            size="sm"
            data-testid="task-details"
            onClick={() => void openDetails()}
          >
            {task.kind === "agent" ? "Details" : "Output"}
          </Button>
          {!stopping && (
            <Button
              variant="danger"
              size="sm"
              data-testid="task-stop"
              aria-label={`Stop ${task.description}`}
              onClick={() => void stop()}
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

// Under the last turn while the agent rests on tasks it started: a line that lists them.
export function BackgroundFold(props: { sessionId: string; tasks: ReadonlyArray<BackgroundTask> }) {
  return props.tasks.length === 0 ? null : <Fold {...props} />
}

function Fold({ sessionId, tasks }: { sessionId: string; tasks: ReadonlyArray<BackgroundTask> }) {
  const setFold = useAtomSet(setFoldAtom)
  const items = useAtomValue(tasksOf(sessionId))
  const open = useAtomValue(foldOf(sessionId)(FOLD_KEY)) ?? false
  const running = runningTasks(sessionId, tasks, items)
  const fold = useRef<HTMLDivElement>(null)
  const toggle = () => {
    setFold({ sessionId, key: FOLD_KEY, open: !open })
    // The fold sits under the last turn, so the tasks it lists would open below the view.
    if (!open)
      requestAnimationFrame(() =>
        fold.current?.scrollIntoView({
          block: "nearest",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        }),
      )
  }
  return (
    <div className="iv-transcript__column" data-testid="background-fold" ref={fold}>
      <div className="iv-transcript__item iv-transcript__item--turn iv-task-fold">
        <button
          type="button"
          className="iv-turn__line iv-turn__line--toggle"
          aria-expanded={open}
          data-testid="background-line"
          onClick={toggle}
        >
          <span className="iv-turn__lead">
            <span className="iv-turn__mark" data-state="running">
              <LiveDot quiet />
            </span>
            <span className="iv-turn__chevron">
              <Icon name="chevron-right" size={12} />
            </span>
          </span>
          <span className="iv-turn__label">
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"} in background
          </span>
        </button>
        {open && (
          <div className="iv-task__list">
            {running.map((task) => (
              <TaskRow key={task.taskId} sessionId={sessionId} task={task} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

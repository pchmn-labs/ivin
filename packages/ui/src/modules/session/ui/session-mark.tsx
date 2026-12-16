import { useAtomValue } from "@effect/atom-react"
import { useEffect, useId, useState } from "react"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { Tooltip } from "../../../core/components/tooltip/tooltip.tsx"
import type { SessionMarkProps } from "@ivin/plugin-api/ui"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { HARNESSES } from "../rules/harnesses.ts"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { ProjectMark } from "../../project/ui/project-mark.tsx"
import { statusLabel } from "@ivin/plugin-api/ui"
import { selectedSessionIdAtom } from "../../tab/atoms/selected-session-id.ts"
import { useWindowFocused } from "../../../core/window/use-window-focused.ts"
import "./session-mark.css"

function ExclamationDisc() {
  return (
    <svg viewBox="0 0 12 12">
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M0 6a6 6 0 1 0 12 0a6 6 0 1 0-12 0ZM5.2 3.1a.8.8 0 0 1 1.6 0v3.6a.8.8 0 0 1-1.6 0ZM5.05 8.9a.95.95 0 1 0 1.9 0a.95.95 0 1 0-1.9 0Z"
      />
    </svg>
  )
}

function QuestionDisc() {
  const cut = useId()
  return (
    <svg viewBox="0 0 12 12">
      <mask id={cut}>
        <rect width="12" height="12" fill="white" />
        <path
          d="M4.35 4.5a1.65 1.65 0 1 1 2.5 1.42c-.55.33-.85.66-.85 1.28v.25"
          fill="none"
          stroke="black"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="6" cy="9.05" r=".9" fill="black" />
      </mask>
      <circle cx="6" cy="6" r="6" fill="currentColor" mask={`url(#${cut})`} />
    </svg>
  )
}

function CheckDisc() {
  const cut = useId()
  return (
    <svg viewBox="0 0 12 12">
      <mask id={cut}>
        <rect width="12" height="12" fill="white" />
        <path
          d="M3.6 6.2l1.7 1.7l3.1-3.5"
          fill="none"
          stroke="black"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </mask>
      <circle cx="6" cy="6" r="6" fill="currentColor" mask={`url(#${cut})`} />
    </svg>
  )
}

function TaskList({ tasks }: { tasks: NonNullable<SessionMarkProps["tasks"]> }) {
  return (
    <ul className="iv-session-mark__tasks">
      {tasks.map((task) => (
        <li key={task.taskId}>
          <Icon name={task.kind === "agent" ? "robot" : "terminal"} size={12} />
          <span>{task.description}</span>
        </li>
      ))}
    </ul>
  )
}

function SessionProject({ path }: { path: string }) {
  const { projects } = useAtomValue(projectsAtom.value)
  // A project closed since draws the creature of its folder's name.
  const project = projects.find((each) => each.path === path) ?? {
    name: path.split(/[\\/]/).findLast((part) => part !== "") ?? path,
    path,
  }
  return (
    <span className="iv-session-mark__project">
      <ProjectMark project={project} size={16} />
    </span>
  )
}

export function SessionMark({
  status,
  harness,
  waitingFor = null,
  tasks = [],
  projectPath,
  sessionId,
  unseen = false,
}: SessionMarkProps) {
  const asks = status === "waiting" && waitingFor === "question"
  const working = status === "working" || status === "preparing_worktree"
  // The session on screen is marked seen at once: hiding its check here keeps it from flashing.
  const selected = useAtomValue(selectedSessionIdAtom) === sessionId
  const onScreen = useWindowFocused() && selected
  const done = status === "idle" && unseen && !onScreen
  const label = (
    <span className="iv-visually-hidden">
      {asks ? "Waiting for your answer" : done ? "Finished, not seen" : statusLabel(status)}
    </span>
  )
  const disc =
    status === "waiting" ? asks ? <QuestionDisc /> : <ExclamationDisc /> : done && <CheckDisc />
  // Set after the first paint, so a mark animates its status changes but not its mounting.
  const [settled, setSettled] = useState(false)
  useEffect(() => setSettled(true), [])
  const mark =
    projectPath !== undefined ? (
      <span
        className="iv-session-mark"
        data-project=""
        data-settled={settled || undefined}
        data-status={status}
        data-harness={harness}
        data-waiting-for={status === "waiting" ? (waitingFor ?? undefined) : undefined}
        data-done={done || undefined}
      >
        {working && <span className="iv-session-mark__ring iv-spinner" aria-hidden="true" />}
        <SessionProject path={projectPath} />
        {/* Always mounted, so it fades out when a turn starts. */}
        <span className="iv-session-mark__corner" aria-hidden="true">
          <HarnessMark mark={HARNESSES[harness].mark} />
        </span>
        {!working && (status !== "idle" || done) && (
          <span className="iv-session-mark__overlay" aria-hidden="true">
            {disc}
          </span>
        )}
        {label}
      </span>
    ) : (
      <span
        className="iv-session-mark"
        data-settled={settled || undefined}
        data-status={status}
        data-waiting-for={status === "waiting" ? (waitingFor ?? undefined) : undefined}
        data-done={done || undefined}
      >
        <HarnessMark mark={HARNESSES[harness].mark} />
        <span
          className={
            status === "working" || status === "preparing_worktree"
              ? "iv-session-mark__overlay iv-spinner"
              : "iv-session-mark__overlay"
          }
          aria-hidden="true"
        >
          {disc}
        </span>
        {label}
      </span>
    )
  // Always mounted: wrapping the mark only in the background would remount it and cut its transitions.
  return (
    <Tooltip
      disabled={status !== "in_background" || tasks.length === 0}
      side="bottom"
      label={tasks.length === 1 ? "1 task in background" : `${tasks.length} tasks in background`}
      content={<TaskList tasks={tasks} />}
    >
      {mark}
    </Tooltip>
  )
}

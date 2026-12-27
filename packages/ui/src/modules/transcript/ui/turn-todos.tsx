import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Todo } from "@ivin/contracts/transcript"
import { Icon } from "@ivin/kit"
import { useRef, type ReactNode } from "react"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { foldOf, setFoldAtom } from "../atoms/folds.ts"
import { useGlide } from "../hooks/use-glide.ts"
import { shownTodos, type TodoGroup as Group, type TodoOutline } from "../rules/todo-outline.ts"
import {
  afterTodosKey,
  beforeLastSteps,
  beforeTodosKey,
  earlierStepsKey,
  earlierTodosKey,
  moreTodosKey,
  todoKey,
  type Step,
} from "../rules/turns.ts"
import { EarlierStepsLine } from "./earlier-steps-line.tsx"
import { StepDrawings } from "./turn-work.tsx"
import { TodoMark } from "./todo-mark.tsx"
import "./turn-todos.css"

const useFold = (sessionId: string, key: string, openByDefault = false) => {
  const open = useAtomValue(foldOf(sessionId)(key)) ?? openByDefault
  const setFold = useAtomSet(setFoldAtom)
  return { open, toggle: () => setFold({ sessionId, key, open: !open }) }
}

type StepList = { sessionId: string; foldKey: string; stepView: (step: Step) => ReactNode }

// The steps in the page are the box's own children, which `useGlide` moves.
function FoldedSteps({
  sessionId,
  foldKey,
  stepView,
  steps,
}: StepList & { steps: ReadonlyArray<Step> }) {
  const { open, toggle } = useFold(sessionId, foldKey)
  if (steps.length === 0) return null
  return (
    <>
      <EarlierStepsLine steps={steps} open={open} onToggle={toggle} />
      {open ? steps.map(stepView) : <StepDrawings steps={steps} sessionId={sessionId} />}
    </>
  )
}

function LastSteps({
  steps,
  live,
  ...list
}: StepList & { steps: ReadonlyArray<Step>; live: boolean }) {
  const earlier = live ? beforeLastSteps(steps) : []
  return (
    <>
      <FoldedSteps {...list} steps={earlier} />
      {steps.slice(earlier.length).map(list.stepView)}
    </>
  )
}

function Heading({
  todos,
  live,
  open,
  onToggle,
}: {
  todos: ReadonlyArray<Todo>
  live: boolean
  open: boolean
  onToggle: (() => void) | undefined
}) {
  const rows = todos.map((todo, index) => {
    // No to-do is in progress once the turn ended.
    const status = todo.status === "in_progress" && !live ? "pending" : todo.status
    return (
      <span key={todo.id} className="iv-turn-todo__row" data-status={status}>
        <TodoMark status={status} />
        <span className="iv-turn-todo__text">{todo.text}</span>
        {onToggle && index === todos.length - 1 && (
          <span className="iv-turn-todo__chevron">
            <Icon name="chevron-right" size={12} />
          </span>
        )}
      </span>
    )
  })
  // The outer box stays when the first step makes the heading a button, so it slides from where it was.
  return (
    <div className="iv-turn-todo" data-testid="turn-todo">
      {onToggle ? (
        <button
          type="button"
          className="iv-turn-todo__line"
          aria-expanded={open}
          onClick={onToggle}
        >
          {rows}
        </button>
      ) : (
        <div className="iv-turn-todo__line">{rows}</div>
      )}
    </div>
  )
}

function TodoSection({
  sessionId,
  rowId,
  group,
  shown,
  current,
  live,
  stepView,
}: {
  sessionId: string
  rowId: string
  group: Group
  // The part of the group a long list shows.
  shown: ReadonlyArray<Todo>
  current: boolean
  live: boolean
  stepView: (step: Step) => ReactNode
}) {
  const key = todoKey(rowId, group.todos[0]!.id)
  const { open, toggle } = useFold(sessionId, key, current)
  const hasSteps = group.steps.length > 0
  return (
    <>
      <Heading todos={shown} live={live} open={open} onToggle={hasSteps ? toggle : undefined} />
      {!open && <StepDrawings steps={group.steps} sessionId={sessionId} />}
      {open && hasSteps && (
        <LastSteps
          sessionId={sessionId}
          foldKey={earlierStepsKey(key)}
          steps={group.steps}
          live={current}
          stepView={stepView}
        />
      )}
    </>
  )
}

function MoreTodos({
  count,
  which,
  open,
  onToggle,
}: {
  count: number
  which: "earlier" | "more"
  open: boolean
  onToggle: () => void
}) {
  if (count <= 0) return null
  return (
    <div className="iv-turn-todo">
      <button
        type="button"
        className="iv-turn-todo__line iv-turn-todo__line--more"
        aria-expanded={open}
        data-testid={`${which}-todos`}
        onClick={onToggle}
      >
        {open && "Hide "}
        {count} {which} to-dos
      </button>
    </div>
  )
}

// A turn's to-dos as its headings, each above the steps made for it.
export function TurnTodos({
  sessionId,
  rowId,
  outline,
  live,
  stepView,
}: {
  sessionId: string
  rowId: string
  outline: TodoOutline
  live: boolean
  stepView: (step: Step) => ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  // One for the session, so the next turn keeps what the user chose.
  const reduced = useFold(sessionId, "todos-reduced")
  const earlier = useFold(sessionId, earlierTodosKey(rowId))
  const more = useFold(sessionId, moreTodosKey(rowId))
  useCommandHandler("todo.toggle", reduced.toggle, live)
  const onlyCurrent = live && reduced.open
  // The keyboard's own change shows at once.
  useGlide(box, onlyCurrent)

  const { todos, groups, currentId } = outline
  const at = live && currentId !== null ? todos.findIndex((todo) => todo.id === currentId) : -1
  const { from, to } = shownTodos(todos.length, at === -1 ? firstLeft(todos) : at)
  const isCurrent = (group: Group) => at >= group.start && at < group.start + group.todos.length
  const first = earlier.open ? 0 : from
  const last = more.open ? todos.length : to
  const shownIn = (group: Group) =>
    group.todos.slice(Math.max(0, first - group.start), Math.max(0, last - group.start))
  const drawn = groups.filter((group) =>
    onlyCurrent ? isCurrent(group) : shownIn(group).length > 0,
  )

  return (
    <div ref={box} className="iv-turn__steps" data-todos>
      {onlyCurrent ? (
        <StepDrawings steps={outline.before} sessionId={sessionId} />
      ) : (
        <>
          <FoldedSteps
            sessionId={sessionId}
            foldKey={beforeTodosKey(rowId)}
            steps={outline.before}
            stepView={stepView}
          />
          <MoreTodos count={from} which="earlier" open={earlier.open} onToggle={earlier.toggle} />
        </>
      )}
      {groups.map((group) =>
        drawn.includes(group) ? (
          <TodoSection
            key={group.todos[0]!.id}
            sessionId={sessionId}
            rowId={rowId}
            group={group}
            shown={onlyCurrent ? group.todos : shownIn(group)}
            current={isCurrent(group)}
            live={live}
            stepView={stepView}
          />
        ) : (
          <StepDrawings key={group.todos[0]!.id} steps={group.steps} sessionId={sessionId} />
        ),
      )}
      {!onlyCurrent && (
        <MoreTodos count={todos.length - to} which="more" open={more.open} onToggle={more.toggle} />
      )}
      <LastSteps
        sessionId={sessionId}
        foldKey={afterTodosKey(rowId)}
        steps={outline.after}
        live={live}
        stepView={stepView}
      />
    </div>
  )
}

const firstLeft = (todos: ReadonlyArray<Todo>) => {
  const index = todos.findIndex(
    (todo) => todo.status === "pending" || todo.status === "in_progress",
  )
  return index === -1 ? todos.length : index
}

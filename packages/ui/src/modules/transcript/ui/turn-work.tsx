import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useNow } from "@ivin/plugin-api/ui"
import { Slot } from "../../../app/slot-renderer.tsx"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { Icon, type IconName } from "@ivin/kit"
import { Disclosure } from "../../../core/components/disclosure/disclosure.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { SessionMarkdown } from "../../file/ui/session-markdown.tsx"
import { shownAgentToolsAtom, transcriptFilterListAtom } from "../../plugin/atoms/contributions.ts"
import { agentToolSummary } from "../rules/agent-tool-call.ts"
import { filterDecision } from "../rules/filter-rows.ts"
import { EarlierStepsLine, Failed } from "./earlier-steps-line.tsx"
import { FoldedRow } from "./folded-row.tsx"
import { TodosLeft } from "./todo-list.tsx"
import { TurnTodos } from "./turn-todos.tsx"
import { ItemSlot } from "./transcript-row.tsx"
import { transcriptOf } from "../atoms/get-items.ts"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { stopAskedAtOf } from "../../session/atoms/stop-asked-at.ts"
import { foldOf, setFoldAtom } from "../atoms/folds.ts"
import { useFollowEnd } from "../hooks/use-follow-end.ts"
import { useLeavingIds } from "../hooks/use-leaving-ids.ts"
import {
  SHOWN_CALLS_WHILE_LIVE,
  callPhrases,
  drawingsOf,
  duration,
  earlierSteps,
  earlierStepsKey,
  pinnedCalls,
  stepOpenByDefault,
  thinkingBody,
  thinkingTitle,
  thoughtKey,
  turnOpenByDefault,
  turnVerb,
  withoutDrawings,
  type Outcome,
  type Step,
  type TurnWork as Work,
} from "../rules/turns.ts"
import { todoCount, todosLeft } from "../rules/todo-outline.ts"
import "./turn-work.css"

export function ElapsedClock({ since }: { since: number }) {
  const now = useNow(1000)
  return <span data-testid="turn-clock">{duration(now - since)}</span>
}

export function LiveDot({ quiet = false }: { quiet?: boolean }) {
  return (
    <span
      className={quiet ? "iv-turn__live" : "iv-turn__live iv-spinner"}
      data-quiet={quiet || undefined}
      aria-hidden="true"
    />
  )
}

type ThinkingItem = Extract<TranscriptItem, { type: "thinking" }>

// The brain says the step's heading is the agent's thinking, not what it wrote.
function ThoughtHeading({
  item,
  sessionId,
  streaming,
}: {
  item: ThinkingItem
  sessionId: string
  streaming: boolean
}) {
  const setFold = useAtomSet(setFoldAtom)
  const key = thoughtKey(item.id)
  const open = useAtomValue(foldOf(sessionId)(key)) ?? false
  return (
    <div data-item-id={item.id}>
      <button
        type="button"
        className="iv-turn__sentence iv-turn__heading"
        aria-expanded={open}
        data-testid="thought-heading"
        onClick={() => setFold({ sessionId, key, open: !open })}
      >
        <span className="iv-turn__brain">
          <Icon name="brain" size={14} />
        </span>
        <span className="iv-turn__title">
          <span className={streaming ? "iv-shimmer" : undefined}>{thinkingTitle(item.text)}</span>
        </span>
        <span className="iv-turn__heading-chevron">
          <Icon name="chevron-right" size={12} />
        </span>
      </button>
      {open && (
        <div className="iv-turn__thought iv-turn__thought--heading">
          <SessionMarkdown text={thinkingBody(item.text)} sessionId={sessionId} />
        </div>
      )}
    </div>
  )
}

function ThinkingRow({
  item,
  sessionId,
  streaming,
}: {
  item: ThinkingItem
  sessionId: string
  streaming: boolean
}) {
  const setFold = useAtomSet(setFoldAtom)
  const key = thoughtKey(item.id)
  const folded = useAtomValue(foldOf(sessionId)(key)) ?? false
  return (
    <Disclosure
      variant="row"
      data-testid="thinking"
      open={folded}
      onOpenChange={(open) => setFold({ sessionId, key, open })}
      lead={<Icon name="brain" size={12} />}
      summary={
        <Text size="sm" tone="muted" lines={1} shimmer={streaming}>
          {thinkingTitle(item.text)}
        </Text>
      }
    >
      <div className="iv-turn__thought">
        <SessionMarkdown text={item.text} sessionId={sessionId} />
      </div>
    </Disclosure>
  )
}

// The drawings of steps that are drawn closed, or not at all.
export function StepDrawings({
  steps,
  sessionId,
}: {
  steps: ReadonlyArray<Step>
  sessionId: string
}) {
  const filters = useAtomValue(transcriptFilterListAtom)
  return drawingsOf(steps).map((item) => {
    const decision = filterDecision(item, filters)
    if (decision === "hide") return null
    const content = <ItemSlot item={item} sessionId={sessionId} />
    return (
      <div key={item.id} className="iv-turn__drawing" data-item-id={item.id}>
        {decision === "fold" ? (
          <FoldedRow sessionId={sessionId} item={item}>
            {content}
          </FoldedRow>
        ) : (
          content
        )}
      </div>
    )
  })
}

export const StepView = memo(function StepView({
  step,
  sessionId,
  foldKey,
  openByDefault,
  current,
  live,
}: {
  step: Step
  sessionId: string
  foldKey: string
  openByDefault: boolean
  current: boolean
  live: boolean
}) {
  const open = useAtomValue(foldOf(sessionId)(foldKey)) ?? openByDefault
  const filters = useAtomValue(transcriptFilterListAtom)
  const agentTools = useAtomValue(shownAgentToolsAtom)
  const setFold = useAtomSet(setFoldAtom)
  const onToggle = () => setFold({ sessionId, key: foldKey, open: !open })
  const shown = useMemo(
    () => (step.calls.length === 0 || open ? withoutDrawings(step).children : pinnedCalls(step)),
    [step, open],
  )
  const scrolls = live && open && shown.length > SHOWN_CALLS_WHILE_LIVE
  const follow = useFollowEnd<HTMLDivElement>(scrolls ? shown : null)
  const decide = (item: TranscriptItem) =>
    filters.length === 0 ? "show" : filterDecision(item, filters)
  const drawn = useMemo(
    () =>
      filters.length === 0
        ? shown
        : shown.filter((item) => filterDecision(item, filters) !== "hide"),
    [shown, filters],
  )
  const maybeFold = (item: TranscriptItem, content: ReactNode) =>
    decide(item) === "fold" ? (
      <FoldedRow sessionId={sessionId} item={item}>
        {content}
      </FoldedRow>
    ) : (
      content
    )
  return (
    <div
      className="iv-turn__step"
      data-testid="turn-step"
      data-failed={step.failed > 0 || undefined}
    >
      {step.steer && decide(step.steer) !== "hide" && (
        <div className="iv-turn__steer" data-testid="turn-steer" data-item-id={step.steer.id}>
          {maybeFold(
            step.steer,
            <Slot slot="transcript.message" props={{ item: step.steer, sessionId }} />,
          )}
        </div>
      )}
      {step.sentence && decide(step.sentence) !== "hide" && (
        <div className="iv-turn__sentence" data-item-id={step.sentence.id}>
          {maybeFold(
            step.sentence,
            <Slot slot="transcript.message" props={{ item: step.sentence, sessionId }} />,
          )}
        </div>
      )}
      {step.thought &&
        decide(step.thought) !== "hide" &&
        maybeFold(
          step.thought,
          <ThoughtHeading
            item={step.thought}
            sessionId={sessionId}
            streaming={current && step.children.length === 0}
          />,
        )}
      {step.calls.length > 0 && (
        <button
          type="button"
          className="iv-turn__summary"
          aria-expanded={open}
          data-testid="step-summary"
          onClick={onToggle}
        >
          <span className="iv-turn__lead">
            <span className="iv-turn__mark">
              <Icon name="stack" size={14} />
            </span>
            <span className="iv-turn__chevron">
              <Icon name="chevron-right" size={12} />
            </span>
          </span>
          <span className="iv-turn__phrases">
            <span className={current ? "iv-shimmer" : undefined}>
              {callPhrases(step.calls, current, (call) => agentToolSummary(call, agentTools)).join(
                " · ",
              )}
            </span>
            <Failed count={step.failed} />
          </span>
        </button>
      )}
      {drawn.length > 0 && (
        <div
          ref={follow.ref}
          className="iv-turn__calls"
          data-scroll={scrolls || undefined}
          onScroll={scrolls ? follow.onScroll : undefined}
          onWheel={scrolls ? follow.onWheel : undefined}
        >
          {drawn.map((item) => (
            <div
              key={item.id}
              className="iv-turn__call"
              data-item-id={item.id}
              data-running={(item.type === "tool_call" && item.status === "running") || undefined}
              data-thinking={item.type === "thinking" || undefined}
            >
              {maybeFold(
                item,
                item.type === "thinking" ? (
                  <ThinkingRow
                    item={item}
                    sessionId={sessionId}
                    streaming={current && item === step.children.at(-1)}
                  />
                ) : (
                  <ItemSlot item={item} sessionId={sessionId} />
                ),
              )}
            </div>
          ))}
        </div>
      )}
      <StepDrawings steps={[step]} sessionId={sessionId} />
    </div>
  )
})

const MARKS: Record<Outcome, IconName> = {
  answered: "check",
  silent: "check",
  stopped: "square",
  failed: "circle-alert",
}

function TurnLine({
  work,
  live,
  stopping,
}: {
  work: Work
  live: boolean
  stopping: boolean
}): ReactNode {
  const verb = turnVerb(work.outcome, live)
  const mark = MARKS[work.outcome]
  const staysInView = work.outcome === "stopped" || work.outcome === "failed"
  return (
    <>
      <span className="iv-turn__lead">
        <span
          className="iv-turn__mark"
          data-outcome={live ? undefined : work.outcome}
          data-state={live ? "running" : staysInView ? work.outcome : undefined}
        >
          {live ? <LiveDot /> : <Icon name={mark} size={mark === "check" ? 12 : 14} />}
        </span>
        <span className="iv-turn__chevron">
          <Icon name="chevron-right" size={12} />
        </span>
      </span>
      <span className="iv-turn__label">
        {live ? (
          <span className="iv-shimmer">
            {stopping ? (
              "Stopping…"
            ) : (
              <>
                {verb} <ElapsedClock since={work.startAt} />
              </>
            )}
          </span>
        ) : (
          `${verb} ${duration(work.endAt - work.startAt)}`
        )}
        {!live && (
          <>
            <span className="iv-turn__dot"> · </span>
            {work.calls} {work.calls === 1 ? "tool call" : "tool calls"}
          </>
        )}
        {live && work.outline !== null && (
          <>
            <span className="iv-turn__dot"> · </span>
            {todoCount(work.outline.todos)} {work.outline.todos.length === 1 ? "to-do" : "to-dos"}
          </>
        )}
        <Failed count={work.failed} />
      </span>
    </>
  )
}

export const TurnWork = memo(function TurnWork({
  sessionId,
  rowId,
  live,
}: {
  sessionId: string
  rowId: string
  live: boolean
}) {
  const work = useAtomValue(transcriptOf(sessionId).work(live)(rowId))
  const stepLine = useAtomValue(settingsAtom).transcript.stepLine
  const stopAskedAt = useAtomValue(stopAskedAtOf(sessionId))
  const stopping = live && work !== null && stopAskedAt !== null && stopAskedAt >= work.startAt
  const setFold = useAtomSet(setFoldAtom)
  const earlierOpen = useAtomValue(foldOf(sessionId)(earlierStepsKey(rowId))) ?? false
  const turnFold = useAtomValue(foldOf(sessionId)(rowId))
  const earlier = work === null ? [] : earlierSteps(work, live)
  const firstShown = earlierOpen ? 0 : earlier.length
  const leaving = useLeavingIds(
    work?.steps.slice(firstShown).map((step) => step.id) ?? [],
    earlierOpen,
  )
  if (work === null) return null
  const toggle = (key: string, open: boolean) => setFold({ sessionId, key, open: !open })
  const open = turnFold ?? turnOpenByDefault(work, live)
  const hasSteps = work.steps.length > 0 || work.outline !== null
  const left = live ? null : work.todoList
  const stepView = (step: Step) => {
    const index = work.steps.indexOf(step)
    return (
      <StepView
        key={step.id}
        step={step}
        sessionId={sessionId}
        foldKey={step.id}
        openByDefault={stepOpenByDefault(work, index, live)}
        current={live && index === work.steps.length - 1}
        live={live}
      />
    )
  }

  return (
    <div
      className="iv-turn"
      data-testid="turn"
      data-live={live || undefined}
      data-ended={!live || undefined}
      data-outcome={live ? undefined : work.outcome}
      data-step-line={live ? stepLine : undefined}
    >
      {!hasSteps ? (
        <div className="iv-turn__line">
          <TurnLine work={work} live={live} stopping={stopping} />
        </div>
      ) : (
        <button
          type="button"
          className="iv-turn__line iv-turn__line--toggle"
          aria-expanded={open}
          data-testid="turn-line"
          onClick={() => toggle(rowId, open)}
        >
          <TurnLine work={work} live={live} stopping={stopping} />
        </button>
      )}
      {left && !left.closed && todosLeft(left.todos) > 0 && (
        <TodosLeft sessionId={sessionId} toolCallId={left.toolCallId} todos={left.todos} />
      )}
      {open && work.outline !== null && (
        <TurnTodos
          sessionId={sessionId}
          rowId={rowId}
          outline={work.outline}
          live={live}
          stepView={stepView}
        />
      )}
      {open && work.outline === null && work.steps.length > 0 && (
        <div className="iv-turn__steps">
          {earlier.length > 0 && (
            <EarlierStepsLine
              steps={earlier}
              open={earlierOpen}
              fresh={leaving.size > 0}
              onToggle={() => toggle(earlierStepsKey(rowId), earlierOpen)}
            />
          )}
          <StepDrawings steps={work.steps.slice(0, firstShown)} sessionId={sessionId} />
          {work.steps.map((step, index) => {
            const gone = index < firstShown
            if (gone && !leaving.has(step.id)) return null
            const view = stepView(gone ? withoutDrawings(step) : step)
            return gone ? (
              <div key={step.id} className="iv-turn__leaving">
                <div className="iv-turn__leaving-body">{view}</div>
              </div>
            ) : (
              view
            )
          })}
        </div>
      )}
    </div>
  )
})

export function PromptBubble({ prompt }: { prompt: string }) {
  const [open, setOpen] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const text = useRef<HTMLSpanElement>(null)
  // Measured only while folded: an open bubble has no clamp to overflow.
  useLayoutEffect(() => {
    const el = text.current
    if (!open && el) setOverflows(el.scrollHeight > el.clientHeight)
  }, [prompt, open])
  return (
    <div className="iv-turn__prompt" data-testid="task-prompt" data-folded={!open || undefined}>
      <span ref={text} className="iv-turn__prompt-text">
        {prompt}
      </span>
      {(overflows || open) && (
        <button
          type="button"
          className="iv-turn__prompt-toggle"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  )
}

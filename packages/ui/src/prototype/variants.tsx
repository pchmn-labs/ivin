import { useState, type ReactNode } from "react"
import { Disclosure } from "../core/components/disclosure/disclosure.tsx"
import { Icon, type IconName } from "../core/components/icon/icon.tsx"
import { Markdown } from "../core/components/markdown/markdown.tsx"
import { Stack } from "../core/components/stack/stack.tsx"
import { Text } from "../core/components/text/text.tsx"
import {
  CLAUDE_TURN,
  GEMINI_TURN,
  callPhrase,
  flatten,
  thoughtBody,
  thoughtTitle,
  type CallKind,
  type DemoTurn,
  type WorkItem,
} from "./data.ts"

type Thought = Extract<WorkItem, { type: "thought" }>
type Call = Extract<WorkItem, { type: "call" }>

interface Step {
  id: string
  heading:
    | { kind: "text"; item: Extract<WorkItem, { type: "text" }> }
    | { kind: "thought"; item: Thought; title: string }
    | null
  children: WorkItem[]
}

type Folds = [Map<string, boolean>, (id: string, open: boolean) => void]

const ICONS: Record<CallKind, IconName> = {
  read: "file",
  search: "search",
  agent: "robot",
  command: "terminal",
  edit: "pencil",
}

const groupSteps = (items: ReadonlyArray<WorkItem>, thoughtHeads: boolean): Step[] => {
  const steps: Step[] = []
  for (const item of items) {
    const title = item.type === "thought" ? thoughtTitle(item.text) : null
    if (item.type === "text")
      steps.push({ id: item.id, heading: { kind: "text", item }, children: [] })
    else if (item.type === "thought" && thoughtHeads && title !== null)
      steps.push({ id: item.id, heading: { kind: "thought", item, title }, children: [] })
    else {
      if (steps.length === 0) steps.push({ id: `${item.id}:start`, heading: null, children: [] })
      steps.at(-1)!.children.push(item)
    }
  }
  return steps
}

function CallRow({ item }: { item: Call }) {
  return (
    <Stack as="span" direction="row" gap={2} align="center" grow>
      <Icon name={ICONS[item.kind]} size={12} />
      <Text tone="faint">{item.name}</Text>
      <Stack as="span" grow>
        <Text size="sm" tone="faint" mono truncate>
          {item.arg}
        </Text>
      </Stack>
    </Stack>
  )
}

// The thought as a row among the calls, without italics: its title when it has one.
function ThoughtRow({ item, folds }: { item: Thought; folds: Folds }) {
  const [open, setOpen] = folds
  const title = thoughtTitle(item.text)
  return (
    <Disclosure
      variant="row"
      open={open.get(item.id) ?? false}
      onOpenChange={(next) => setOpen(item.id, next)}
      lead={<Icon name="brain" size={12} />}
      summary={
        <Stack as="span" grow>
          {title === null ? (
            <Text size="sm" tone="muted" lines={2}>
              {flatten(item.text)}
            </Text>
          ) : (
            <Text size="sm" tone="muted" truncate>
              {title}
            </Text>
          )}
        </Stack>
      }
    >
      <div className="iv-turn__thought proto-thought-body">
        <Markdown text={title === null ? item.text : thoughtBody(item.text)} />
      </div>
    </Disclosure>
  )
}

function Calls({ items, folds }: { items: ReadonlyArray<WorkItem>; folds: Folds }) {
  if (items.length === 0) return null
  return (
    <div className="iv-turn__calls">
      {items.map((item) => (
        <div
          key={item.id}
          className="iv-turn__call"
          data-thinking={item.type === "thought" || undefined}
        >
          {item.type === "thought" ? (
            <ThoughtRow item={item} folds={folds} />
          ) : item.type === "call" ? (
            <CallRow item={item} />
          ) : null}
        </div>
      ))}
    </div>
  )
}

function Summary({
  calls,
  open,
  onToggle,
  lead,
}: {
  calls: Call[]
  open: boolean
  onToggle: () => void
  lead?: ReactNode
}) {
  const failed = calls.filter((c) => c.failed).length
  return (
    <button type="button" className="iv-turn__summary" aria-expanded={open} onClick={onToggle}>
      <span className="iv-turn__lead">
        <span className="iv-turn__mark">
          <Icon name="stack" size={14} />
        </span>
        <span className="iv-turn__chevron">
          <Icon name="chevron-right" size={12} />
        </span>
      </span>
      <span className="iv-turn__phrases">
        {lead}
        {calls.length > 0 && <span>{callPhrase(calls)}</span>}
        {failed > 0 && (
          <>
            <span className="iv-turn__dot"> · </span>
            <span className="iv-turn__failed">{failed} failed</span>
          </>
        )}
      </span>
    </button>
  )
}

function Sentence({ text }: { text: string }) {
  return (
    <div className="iv-turn__sentence">
      <Markdown text={text} />
    </div>
  )
}

type StepRender = (step: Step, folds: Folds) => ReactNode

// Today's structure: only what the agent writes heads a step.
const rowStep: StepRender = (step, folds) => {
  const [open, setOpen] = folds
  const calls = step.children.filter((c): c is Call => c.type === "call")
  const stepOpen = open.get(step.id) ?? true
  return (
    <div key={step.id} className="iv-turn__step">
      {step.heading?.kind === "text" && <Sentence text={step.heading.item.text} />}
      {calls.length > 0 && (
        <Summary calls={calls} open={stepOpen} onToggle={() => setOpen(step.id, !stepOpen)} />
      )}
      {(calls.length === 0 || stepOpen) && <Calls items={step.children} folds={folds} />}
    </div>
  )
}

interface NarrationLook {
  // The brain takes the timeline dot's place, or sits before the title with the dot kept.
  mark: "gutter" | "inline"
  tone: "muted" | "prose"
  size: "md" | "sm"
}

// The thought's title is the step's sentence; the brain says it is a thought, not what the agent wrote.
const narrationStep =
  (look: NarrationLook): StepRender =>
  (step, folds) => {
    if (step.heading?.kind !== "thought") return rowStep(step, folds)
    const [open, setOpen] = folds
    const { item, title } = step.heading
    const calls = step.children.filter((c): c is Call => c.type === "call")
    const stepOpen = open.get(step.id) ?? true
    const bodyOpen = open.get(item.id) ?? false
    return (
      <div
        key={step.id}
        className="iv-turn__step proto-narrated"
        data-mark={look.mark}
        data-tone={look.tone}
        data-size={look.size}
      >
        <button
          type="button"
          className="iv-turn__sentence proto-narration"
          aria-expanded={bodyOpen}
          onClick={() => setOpen(item.id, !bodyOpen)}
        >
          <span className="proto-narration__brain">
            <Icon name="brain" size={look.size === "sm" ? 12 : 14} />
          </span>
          <span className="proto-narration__title">{title}</span>
          <span className="proto-narration__chevron">
            <Icon name="chevron-right" size={12} />
          </span>
        </button>
        {bodyOpen && (
          <div className="iv-turn__thought proto-narration__body">
            <Markdown text={thoughtBody(item.text)} />
          </div>
        )}
        {calls.length > 0 && (
          <Summary calls={calls} open={stepOpen} onToggle={() => setOpen(step.id, !stepOpen)} />
        )}
        {stepOpen && <Calls items={step.children} folds={folds} />}
      </div>
    )
  }

// One line per step: the thought's title names the step, its calls follow as the detail.
const titledStep: StepRender = (step, folds) => {
  if (step.heading?.kind !== "thought") return rowStep(step, folds)
  const [open, setOpen] = folds
  const { item, title } = step.heading
  const calls = step.children.filter((c): c is Call => c.type === "call")
  const stepOpen = open.get(step.id) ?? false
  return (
    <div key={step.id} className="iv-turn__step proto-titled" data-open={stepOpen || undefined}>
      <Summary
        calls={calls}
        open={stepOpen}
        onToggle={() => setOpen(step.id, !stepOpen)}
        lead={
          <>
            <span className="proto-titled__title">{title}</span>
            {calls.length > 0 && <span className="iv-turn__dot"> · </span>}
          </>
        }
      />
      {stepOpen && (
        <>
          <div className="iv-turn__thought proto-titled__body">
            <Markdown text={thoughtBody(item.text)} />
          </div>
          <Calls items={step.children} folds={folds} />
        </>
      )}
    </div>
  )
}

function Turn({
  turn,
  thoughtHeads,
  renderStep,
}: {
  turn: DemoTurn
  thoughtHeads: boolean
  renderStep: StepRender
}) {
  const [folds, setFolds] = useState(new Map<string, boolean>())
  const toggle = (id: string, open: boolean) => setFolds((map) => new Map(map).set(id, open))
  const turnOpen = folds.get(turn.id) ?? true
  const steps = groupSteps(turn.items, thoughtHeads)
  const calls = turn.items.filter((item) => item.type === "call").length
  return (
    <section className="proto-turn">
      <div className="proto-harness">{turn.harness}</div>
      <div className="proto-user">
        <div className="iv-block iv-block--bubble">{turn.prompt}</div>
      </div>
      <div className="iv-turn" data-ended="" data-outcome="answered">
        <button
          type="button"
          className="iv-turn__line iv-turn__line--toggle"
          aria-expanded={turnOpen}
          onClick={() => toggle(turn.id, !turnOpen)}
        >
          <span className="iv-turn__lead">
            <span className="iv-turn__mark" data-outcome="answered">
              <Icon name="check" size={12} />
            </span>
            <span className="iv-turn__chevron">
              <Icon name="chevron-right" size={12} />
            </span>
          </span>
          <span className="iv-turn__label">
            Worked for {turn.duration}
            <span className="iv-turn__dot"> · </span>
            {calls} tool calls
          </span>
        </button>
        {turnOpen && (
          <div className="iv-turn__steps">
            {steps.map((step) => renderStep(step, [folds, toggle]))}
          </div>
        )}
      </div>
      <div className="proto-answer">
        <Markdown text={turn.answer} />
      </div>
    </section>
  )
}

export interface Variant {
  name: string
  render: () => ReactNode
}

const page = (thoughtHeads: boolean, renderStep: StepRender) => () => (
  <>
    <Turn turn={GEMINI_TURN} thoughtHeads={thoughtHeads} renderStep={renderStep} />
    <Turn turn={CLAUDE_TURN} thoughtHeads={thoughtHeads} renderStep={renderStep} />
  </>
)

export const VARIANTS: Variant[] = [
  {
    name: "Gutter",
    render: page(true, narrationStep({ mark: "gutter", tone: "muted", size: "md" })),
  },
  {
    name: "Inline",
    render: page(true, narrationStep({ mark: "inline", tone: "muted", size: "md" })),
  },
  {
    name: "Same voice",
    render: page(true, narrationStep({ mark: "gutter", tone: "prose", size: "md" })),
  },
  {
    name: "Small",
    render: page(true, narrationStep({ mark: "gutter", tone: "muted", size: "sm" })),
  },
]

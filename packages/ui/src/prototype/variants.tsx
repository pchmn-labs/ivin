import { PreviewCard } from "@base-ui/react/preview-card"
import type { ComponentType, ReactNode } from "react"
import type { IconName, Tone } from "@ivin/plugin-api/ui"
import { Icon } from "../core/components/icon/icon.tsx"
import { Pill } from "../core/components/pill/pill.tsx"
import "../core/theme/tones.css"

type State = "open" | "draft" | "merged" | "closed" | "completed" | "not_planned"

interface Ref {
  readonly number: number
  readonly kind: "issue" | "pr"
  readonly state: State
  readonly title: string
  readonly excerpt: string
  readonly author: string
  readonly updated: string
  readonly labels: ReadonlyArray<string>
  readonly comments: number
  readonly checks?: { readonly passed: number; readonly failed: number; readonly running: number }
  readonly review?: "Review required" | "Approved" | "Changes requested"
  readonly branch?: string
}

const REFS: Record<number, Ref> = {
  45: {
    number: 45,
    kind: "issue",
    state: "open",
    title: "Transcript and session ideas still to consider, taken from monocode",
    excerpt:
      "Ideas noted while comparing ivin's transcript with monocode's during the milestone 1 redesign. Several have shipped since; what is left needs data or contracts ivin does not have yet.",
    author: "pchmn",
    updated: "6 days ago",
    labels: ["needs-triage", "enhancement"],
    comments: 4,
  },
  37: {
    number: 37,
    kind: "pr",
    state: "merged",
    title: "Pick the model, effort and permission mode under the composer",
    excerpt: "Moves the run options from the session menu to a row under the composer.",
    author: "pchmn",
    updated: "3 weeks ago",
    labels: [],
    comments: 2,
    branch: "feat/37-composer-run-options",
  },
  38: {
    number: 38,
    kind: "pr",
    state: "merged",
    title: "Pick the branch and working folder under the composer",
    excerpt: "The status line holds the session's location with its pickers.",
    author: "pchmn",
    updated: "3 weeks ago",
    labels: [],
    comments: 0,
    branch: "feat/38-location-pickers",
  },
  126: {
    number: 126,
    kind: "issue",
    state: "completed",
    title: "Show what a turn changed in a Changes tab",
    excerpt: "A tab beside the chat lists the files the session changed, with their diffs.",
    author: "pchmn",
    updated: "2 weeks ago",
    labels: ["enhancement"],
    comments: 1,
  },
  127: {
    number: 127,
    kind: "pr",
    state: "open",
    title: "Add the Changes tab beside the chat",
    excerpt: "Lists the working folder's changes and the branch's commits, each with its diff.",
    author: "pchmn",
    updated: "2 hours ago",
    labels: [],
    comments: 3,
    checks: { passed: 5, failed: 0, running: 1 },
    review: "Review required",
    branch: "feat/127-changes-tab",
  },
  305: {
    number: 305,
    kind: "pr",
    state: "draft",
    title: "Preview an approval's whole tool input",
    excerpt: "The approval sheet shows the input on one line; this opens it in full.",
    author: "pchmn",
    updated: "yesterday",
    labels: [],
    comments: 0,
    checks: { passed: 4, failed: 1, running: 0 },
    branch: "feat/305-approval-preview",
  },
  211: {
    number: 211,
    kind: "issue",
    state: "not_planned",
    title: "Copy a whole message from its actions",
    excerpt: "Only code blocks have a Copy button.",
    author: "pchmn",
    updated: "a month ago",
    labels: ["wontfix"],
    comments: 2,
  },
}

const LOOK: Record<State, { issue: IconName; pr: IconName; tone: Tone; label: string }> = {
  open: { issue: "issue-open", pr: "git-pull-request", tone: "hue-0", label: "Open" },
  draft: { issue: "issue-open", pr: "git-pull-request-draft", tone: "muted", label: "Draft" },
  merged: { issue: "git-merge", pr: "git-merge", tone: "hue-3", label: "Merged" },
  closed: { issue: "circle-check", pr: "git-pull-request-closed", tone: "hue-4", label: "Closed" },
  completed: { issue: "circle-check", pr: "circle-check", tone: "hue-3", label: "Closed" },
  not_planned: {
    issue: "issue-not-planned",
    pr: "issue-not-planned",
    tone: "muted",
    label: "Not planned",
  },
}

const lookOf = (ref: Ref) => {
  const look = LOOK[ref.state]
  return { icon: look[ref.kind], tone: look.tone, label: look.label }
}

const urlOf = (ref: Ref) =>
  `https://github.com/pchmn-labs/ivin/${ref.kind === "pr" ? "pull" : "issues"}/${ref.number}`

type Chip = ComponentType<{ readonly number: number }>

// Renders `#N` through `Chip`; a number with no data stays text, as an unknown number does.
function Text({ chip: C, children }: { chip: Chip; children: string }) {
  const parts = children.split(/(#\d+)/)
  return (
    <>
      {parts.map((part, index) => {
        const number = /^#\d+$/.test(part) ? Number(part.slice(1)) : null
        return number !== null && REFS[number] ? <C key={index} number={number} /> : part
      })}
    </>
  )
}

function Card({
  className,
  side = "bottom",
  children,
}: {
  className: string
  side?: "top" | "bottom"
  children: ReactNode
}) {
  return (
    <PreviewCard.Portal>
      <PreviewCard.Positioner side={side} align="start" sideOffset={6} collisionPadding={8}>
        <PreviewCard.Popup className={`pt-card ${className}`}>{children}</PreviewCard.Popup>
      </PreviewCard.Positioner>
    </PreviewCard.Portal>
  )
}

function Conversation({ chip }: { chip: Chip }) {
  const T = ({ children }: { children: string }) => <Text chip={chip}>{children}</Text>
  return (
    <div className="pt-window">
      <div className="pt-chat">
        <div className="pt-bubble">
          <T>faudrait maj ce ticket car pas mal de choses ont été faites : #45</T>
        </div>
        <div className="pt-turn">Sonnet 5.5 worked for 49s</div>
        <div className="pt-answer">
          <p>
            <T>
              J'ai mis à jour le ticket #45. Son titre ne change pas, et il garde le label
              needs-triage.
            </T>
          </p>
          <p className="pt-strong">Fait, déplacé dans une section « Done »</p>
          <ul>
            <li>
              <T>
                Composer controls : modèle, effort et permission mode sous le composer, comme la
                branche et le dossier de travail (#37, #38).
              </T>
            </li>
          </ul>
          <p className="pt-strong">Reste à faire</p>
          <ul>
            <li>
              <T>
                Turn summary : l'onglet Changes existe (#126, #127), mais rien ne résume un tour
                dans le transcript.
              </T>
            </li>
            <li>
              <T>Approval preview : l'approbation affiche l'input sur une ligne (#305).</T>
            </li>
            <li>
              <T>
                Message actions : seuls les blocs de code ont un bouton Copy (#211). Le #9999 cité
                dans l'ancien ticket n'existe pas.
              </T>
            </li>
          </ul>
        </div>
        <div className="pt-composer">Ask the agent, paste an image, /skills, @files</div>
      </div>
    </div>
  )
}

// Quiet: the reference reads as text; the card is a two-line glance.
function QuietChip({ number }: { number: number }) {
  const ref = REFS[number]!
  const look = lookOf(ref)
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        delay={250}
        closeDelay={120}
        href={urlOf(ref)}
        className="q-chip"
        data-tone={look.tone}
      >
        <Icon name={look.icon} size={12} />#{ref.number}
      </PreviewCard.Trigger>
      <Card className="q-card">
        <div className="q-title">
          <span className="q-icon" data-tone={look.tone}>
            <Icon name={look.icon} size={14} />
          </span>
          <span>{ref.title}</span>
        </div>
        <div className="q-meta">
          {look.label} · {ref.kind === "pr" ? "Pull request" : "Issue"} #{ref.number} ·{" "}
          {ref.author}, {ref.updated}
        </div>
      </Card>
    </PreviewCard.Root>
  )
}

// Preview: a tinted pill naming the kind; the card reads like the issue's page.
function PreviewChip({ number }: { number: number }) {
  const ref = REFS[number]!
  const look = lookOf(ref)
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        delay={300}
        closeDelay={150}
        href={urlOf(ref)}
        className="p-chip"
        data-tone={look.tone}
      >
        <Icon name={look.icon} size={12} />
        {ref.kind === "pr" ? "PR" : "Issue"} #{ref.number}
      </PreviewCard.Trigger>
      <Card className="p-card">
        <div className="p-head">
          <span className="p-icon" data-tone={look.tone}>
            <Icon name={look.icon} size={14} />
          </span>
          <span className="p-source">pchmn-labs/ivin · #{ref.number}</span>
          <Pill tone={look.tone}>{look.label}</Pill>
        </div>
        <p className="p-title">{ref.title}</p>
        <p className="p-excerpt">{ref.excerpt}</p>
        <p className="p-byline">
          {ref.author} · Updated {ref.updated}
        </p>
        {ref.labels.length > 0 && (
          <div className="p-tags">
            {ref.labels.map((label) => (
              <Pill key={label} tone="muted">
                {label}
              </Pill>
            ))}
          </div>
        )}
        <p className="p-hint">
          <Icon name="external-link" size={12} />
          Click to open on GitHub
        </p>
      </Card>
    </PreviewCard.Root>
  )
}

const checksPill = (checks: NonNullable<Ref["checks"]>) => {
  if (checks.failed > 0) {
    return (
      <Pill tone="danger" status="failed">
        {checks.failed} failing · {checks.passed} passed
      </Pill>
    )
  }
  if (checks.running > 0) {
    return (
      <Pill tone="muted" status="running">
        {checks.running} running · {checks.passed} passed
      </Pill>
    )
  }
  return (
    <Pill tone="accent" status="passed">
      {checks.passed} passed
    </Pill>
  )
}

// Titled: the chip carries the title, so the card is about where the work stands.
function TitledChip({ number }: { number: number }) {
  const ref = REFS[number]!
  const look = lookOf(ref)
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger delay={300} closeDelay={150} href={urlOf(ref)} className="t-chip">
        <span className="t-icon" data-tone={look.tone}>
          <Icon name={look.icon} size={12} />
        </span>
        <span className="t-number">#{ref.number}</span>
        <span className="t-title">{ref.title}</span>
      </PreviewCard.Trigger>
      <Card className="t-card">
        <div className="t-band" data-tone={look.tone}>
          <Icon name={look.icon} size={14} />
          <span>
            {look.label} {ref.kind === "pr" ? "pull request" : "issue"}
          </span>
          <span className="t-band-end">#{ref.number}</span>
        </div>
        <div className="t-body">
          <p className="t-card-title">{ref.title}</p>
          {ref.branch !== undefined && <p className="t-branch">{ref.branch}</p>}
          {(ref.checks !== undefined || ref.review !== undefined) && (
            <div className="t-pills">
              {ref.checks !== undefined && checksPill(ref.checks)}
              {ref.review !== undefined && <Pill tone="muted">{ref.review}</Pill>}
            </div>
          )}
          <dl className="t-facts">
            <dt>Author</dt>
            <dd>{ref.author}</dd>
            <dt>Updated</dt>
            <dd>{ref.updated}</dd>
            <dt>Comments</dt>
            <dd>{ref.comments}</dd>
            {ref.labels.length > 0 && (
              <>
                <dt>Labels</dt>
                <dd>{ref.labels.join(", ")}</dd>
              </>
            )}
          </dl>
        </div>
      </Card>
    </PreviewCard.Root>
  )
}

export const VARIANTS: ReadonlyArray<{ name: string; render: ComponentType }> = [
  { name: "Quiet", render: () => <Conversation chip={QuietChip} /> },
  { name: "Preview", render: () => <Conversation chip={PreviewChip} /> },
  { name: "Titled", render: () => <Conversation chip={TitledChip} /> },
]

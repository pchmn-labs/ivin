import { Button } from "../core/components/button/button.tsx"
import { Dialog } from "../core/components/dialog/dialog.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { StatusTile } from "../core/components/status-tile/status-tile.tsx"
import { PreviewCard } from "@base-ui/react/preview-card"
import type { IconName, ReferenceCard, Tone } from "@ivin/plugin-api/ui"
import { DateTime } from "effect"
import type { ReactNode } from "react"
import { ReferenceCardPopup } from "../core/components/reference-chip/reference-card-popup.tsx"
import { ReferenceSummary } from "../core/components/reference-chip/reference-summary.tsx"
import "../core/components/reference-chip/reference-chip.css"
import { lossOf, plural, type PullState, type Worktree } from "./model.ts"

const PULL_LOOK: Record<PullState, { icon: IconName; tone: Tone; label: string }> = {
  open: { icon: "git-pull-request", tone: "hue-0", label: "Open" },
  draft: { icon: "git-pull-request-draft", tone: "muted", label: "Draft" },
  merged: { icon: "git-merge", tone: "hue-3", label: "Merged" },
  closed: { icon: "git-pull-request-closed", tone: "hue-4", label: "Closed" },
}

export function PullTile({ pull }: { pull: NonNullable<Worktree["pull"]> }) {
  const look = PULL_LOOK[pull.state]
  return <StatusTile icon={look.icon} tone={look.tone} label={`#${pull.number} ${look.label}`} />
}

export function PullLabel({ pull }: { pull: NonNullable<Worktree["pull"]> }) {
  const look = PULL_LOOK[pull.state]
  return (
    <span className="proto-ref">
      <span className={`proto-ref__icon proto-tone-${look.tone}`}>
        <Icon name={look.icon} size={14} />
      </span>
      #{pull.number} <span className="proto-faint">{look.label.toLowerCase()}</span>
    </span>
  )
}

export function IssueLabel({ issue }: { issue: NonNullable<Worktree["issue"]> }) {
  return (
    <span className="proto-ref">
      <span className={`proto-ref__icon proto-tone-${issue.open ? "hue-0" : "hue-3"}`}>
        <Icon name={issue.open ? "issue-open" : "circle-check"} size={14} />
      </span>
      #{issue.number} <span className="proto-faint">{issue.open ? "open" : "closed"}</span>
    </span>
  )
}

const ago = (hours: number) => DateTime.makeUnsafe(Date.now() - hours * 3_600_000)

const pullCard = (pull: NonNullable<Worktree["pull"]>): ReferenceCard => ({
  source: `pchmn-labs/ivin · #${pull.number}`,
  state: PULL_LOOK[pull.state].label,
  title: pull.title,
  ...(pull.excerpt !== undefined && { excerpt: pull.excerpt }),
  author: pull.author,
  updatedAt: ago(pull.hoursAgo),
})

const issueLook = (issue: NonNullable<Worktree["issue"]>) =>
  issue.open
    ? { icon: "issue-open" as const, tone: "hue-0" as const, label: "Open" }
    : { icon: "circle-check" as const, tone: "hue-3" as const, label: "Closed" }

// The card the GitHub plugin shows on a reference chip, opened after a hover on `children`.
function Hover({
  href,
  card,
  icon,
  tone,
  children,
}: {
  href: string
  card: ReferenceCard
  icon: IconName
  tone: Tone
  children: ReactNode
}) {
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        delay={300}
        closeDelay={150}
        href={href}
        className="proto-hover"
        onClick={(event) => event.preventDefault()}
      >
        {children}
      </PreviewCard.Trigger>
      <ReferenceCardPopup card={card} icon={icon} tone={tone} />
    </PreviewCard.Root>
  )
}

export function PullHover({
  pull,
  children,
}: {
  pull: NonNullable<Worktree["pull"]>
  children: ReactNode
}) {
  const look = PULL_LOOK[pull.state]
  return (
    <Hover
      href={`https://github.com/pchmn-labs/ivin/pull/${pull.number}`}
      card={pullCard(pull)}
      icon={look.icon}
      tone={look.tone}
    >
      {children}
    </Hover>
  )
}

export function IssueHover({
  issue,
  children,
}: {
  issue: NonNullable<Worktree["issue"]>
  children: ReactNode
}) {
  const look = issueLook(issue)
  return (
    <Hover
      href={`https://github.com/pchmn-labs/ivin/issues/${issue.number}`}
      card={{ source: `pchmn-labs/ivin · #${issue.number}`, state: look.label, title: issue.title }}
      icon={look.icon}
      tone={look.tone}
    >
      {children}
    </Hover>
  )
}

export function PullSummary({ pull }: { pull: NonNullable<Worktree["pull"]> }) {
  const look = PULL_LOOK[pull.state]
  return <ReferenceSummary icon={look.icon} tone={look.tone} card={pullCard(pull)} compact />
}

export function IssueSummary({ issue }: { issue: NonNullable<Worktree["issue"]> }) {
  const look = issueLook(issue)
  return (
    <ReferenceSummary
      icon={look.icon}
      tone={look.tone}
      card={{ source: `pchmn-labs/ivin · #${issue.number}`, state: look.label, title: issue.title }}
      compact
    />
  )
}

export const nameOf =(w: Worktree) => w.branch ?? `${w.folder} (detached)`

// Deleting asks first only when something is lost.
export function ConfirmDelete({
  worktrees,
  onConfirm,
  onCancel,
}: {
  worktrees: readonly Worktree[]
  onConfirm: () => void
  onCancel: () => void
}) {
  const lossy = worktrees.filter((w) => lossOf(w).length > 0)
  const one = worktrees.length === 1 ? worktrees[0]! : null
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onCancel()}
      title={one ? "Delete this worktree?" : `Delete ${plural(worktrees.length, "worktree")}?`}
      description={
        one
          ? `Its local branch goes too; ${one.pull ? "the branch on GitHub stays" : "nothing of it is on GitHub"}.`
          : "Their local branches go too; branches on GitHub stay."
      }
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {lossy.length > 0 ? "Delete and lose changes" : "Delete"}
          </Button>
        </>
      }
    >
      {lossy.length > 0 && (
        <ul className="proto-loss">
          {lossy.map((w) => (
            <li key={w.id}>
              <span className="proto-mono">{nameOf(w)}</span>
              <span className="proto-loss__what">{lossOf(w).join(", ")}</span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

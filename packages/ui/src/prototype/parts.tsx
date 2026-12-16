import { Button } from "../core/components/button/button.tsx"
import { Dialog } from "../core/components/dialog/dialog.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { StatusTile } from "../core/components/status-tile/status-tile.tsx"
import type { IconName, Tone } from "@ivin/plugin-api/ui"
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

export const nameOf = (w: Worktree) => w.branch ?? `${w.folder} (detached)`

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

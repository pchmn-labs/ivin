import { useState } from "react"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { Dialog } from "../core/components/dialog/dialog.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { KeyHints } from "../core/components/key-hints/key-hints.tsx"
import { ListRow } from "../core/components/list-row/list-row.tsx"
import { ListSection } from "../core/components/list-section/list-section.tsx"
import { Tooltip } from "../core/components/tooltip/tooltip.tsx"
import "../modules/session/ui/archived-session-list.css"
import {
  lossOf,
  plural,
  reasonOf,
  verdictOf,
  type Verdict,
  type Worktree,
} from "./model.ts"
import { ConfirmDelete, IssueLabel, nameOf, PullLabel, PullTile } from "./parts.tsx"
import type { Variant, VariantParts } from "./stage.tsx"

const GROUPS: ReadonlyArray<{ verdict: Verdict; label: string }> = [
  { verdict: "canGo", label: "Can go" },
  { verdict: "decide", label: "Needs a decision" },
  { verdict: "inUse", label: "In use" },
]

// Asks only when something is lost; otherwise deletes at once.
function useDelete(remove: (ids: readonly string[]) => void) {
  const [pending, setPending] = useState<readonly Worktree[] | null>(null)
  const request = (worktrees: readonly Worktree[]) => {
    if (worktrees.some((w) => lossOf(w).length > 0)) setPending(worktrees)
    else remove(worktrees.map((w) => w.id))
  }
  const dialog = pending && (
    <ConfirmDelete
      worktrees={pending}
      onCancel={() => setPending(null)}
      onConfirm={() => {
        remove(pending.map((w) => w.id))
        setPending(null)
      }}
    />
  )
  return { request, dialog }
}

function Column({ model, onClose }: VariantParts) {
  const del = useDelete(model.remove)
  const groups = GROUPS.map((g) => ({
    ...g,
    rows: model.list.filter((w) => verdictOf(w) === g.verdict),
  })).filter((g) => g.rows.length > 0)
  return (
    <nav className="iv-archived-session-list" aria-label="Worktrees">
      <div className="iv-archived-session-list__head">
        <IconButton icon="arrow-left" label="Back to sessions" size="sm" onClick={onClose} />
        <h1 className="iv-archived-session-list__title">Worktrees</h1>
        <span className="iv-archived-session-list__count">{model.list.length}</span>
      </div>
      <div className="iv-archived-session-list__scroll proto-column-scroll">
        {groups.map((g) => (
          <ListSection
            key={g.verdict}
            label={g.label}
            count={g.rows.length}
            {...(g.verdict === "canGo" && {
              actions: (
                <IconButton
                  icon="trash"
                  label={`Delete the ${plural(g.rows.length, "worktree")} that can go`}
                  tooltip={`Delete all ${g.rows.length}`}
                  size="sm"
                  onClick={() => del.request(g.rows)}
                />
              ),
            })}
          >
            <ul className="iv-archived-session-list__rows">
              {g.rows.map((w) => (
                <li key={w.id}>
                  <ListRow
                    leading={
                      w.pull ? (
                        <PullTile pull={w.pull} />
                      ) : (
                        <span className="proto-row-icon">
                          <Icon name={w.branch ? "git-branch" : "worktree"} size={16} />
                        </span>
                      )
                    }
                    title={w.session?.title ?? <span className="proto-mono">{nameOf(w)}</span>}
                    subtitle={
                      <span className={lossOf(w).length > 0 ? "proto-loss-text" : undefined}>
                        {reasonOf(w)}
                      </span>
                    }
                    meta={w.activity}
                    tooltip={{ text: `.worktrees/${w.folder}\n${nameOf(w)}`, mono: true }}
                    {...(verdictOf(w) !== "inUse" && {
                      actions: (
                        <IconButton
                          icon="trash"
                          label={`Delete ${nameOf(w)}`}
                          tooltip="Delete"
                          size="sm"
                          onClick={() => del.request([w])}
                        />
                      ),
                    })}
                  />
                </li>
              ))}
            </ul>
          </ListSection>
        ))}
      </div>
      <div className="iv-archived-session-list__keys" aria-hidden="true">
        <KeyHints
          hints={[
            { key: "⌘⌫", label: "Delete" },
            { key: "Esc", label: "Back" },
          ]}
        />
      </div>
      {del.dialog}
    </nav>
  )
}

function Count({ n, tone }: { n: number; tone?: "loss" }) {
  if (n === 0) return <span className="proto-faint">–</span>
  return <span className={tone === "loss" ? "proto-loss-text" : undefined}>{n}</span>
}

function Ledger({ model, onClose }: VariantParts) {
  const del = useDelete(model.remove)
  const canGo = model.list.filter((w) => verdictOf(w) === "canGo")
  return (
    <section className="proto-ledger" aria-label="Worktrees">
      <header className="proto-ledger__head">
        <IconButton icon="arrow-left" label="Back to the session" size="sm" onClick={onClose} />
        <h1 className="proto-ledger__title">Worktrees</h1>
        <span className="proto-faint">
          {plural(model.list.length, "worktree")} in .worktrees/
        </span>
        <span className="proto-grow" />
        {canGo.length > 0 && (
          <Button variant="secondary" size="sm" onClick={() => del.request(canGo)}>
            Delete the {canGo.length} that can go
          </Button>
        )}
      </header>
      <div className="proto-ledger__scroll">
        <table className="proto-ledger__table">
          <thead>
            <tr>
              <th>Branch</th>
              <th className="proto-num">Uncommitted</th>
              <th className="proto-num">Not in main</th>
              <th>Pull request</th>
              <th>Issue</th>
              <th className="proto-num">Activity</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {model.list.map((w) => {
              const verdict = verdictOf(w)
              return (
                <tr key={w.id} data-verdict={verdict}>
                  <td className="proto-ledger__name">
                    <span className="proto-mono proto-cut">{nameOf(w)}</span>
                    <span className="proto-faint proto-cut">
                      {w.session ? w.session.title : "No session"}
                    </span>
                  </td>
                  <td className="proto-num">
                    <Count n={w.uncommitted} tone="loss" />
                  </td>
                  <td className="proto-num">
                    <Count n={w.ahead} />
                    {w.unpushed > 0 && (
                      <Tooltip content={`${plural(w.unpushed, "commit")} on no other branch`}>
                        <span className="proto-unpushed" tabIndex={0}>
                          <Icon name="circle-alert" size={12} label="Not pushed" />
                        </span>
                      </Tooltip>
                    )}
                  </td>
                  <td>{w.pull ? <PullLabel pull={w.pull} /> : <span className="proto-faint">–</span>}</td>
                  <td>
                    {w.issue ? <IssueLabel issue={w.issue} /> : <span className="proto-faint">–</span>}
                  </td>
                  <td className="proto-num proto-faint">{w.activity}</td>
                  <td className="proto-ledger__actions">
                    {verdict === "inUse" ? (
                      <span className="proto-in-use">{reasonOf(w)}</span>
                    ) : (
                      <IconButton
                        icon="trash"
                        label={`Delete ${nameOf(w)}`}
                        tooltip="Delete"
                        size="sm"
                        onClick={() => del.request([w])}
                      />
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {del.dialog}
    </section>
  )
}

function Sort({ model, onClose }: VariantParts) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(
    () => new Set(model.list.filter((w) => verdictOf(w) === "canGo").map((w) => w.id)),
  )
  const chosen = model.list.filter((w) => checked.has(w.id))
  const files = chosen.reduce((sum, w) => sum + w.uncommitted, 0)
  const commits = chosen.reduce((sum, w) => sum + w.unpushed, 0)
  const loss = [
    ...(files > 0 ? [plural(files, "uncommitted file")] : []),
    ...(commits > 0 ? [plural(commits, "commit") + " on no other branch"] : []),
  ]
  const toggle = (id: string) =>
    setChecked((all) => {
      const next = new Set(all)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Worktrees"
      description="The ones that can go are checked. Check the others you no longer need."
      actions={
        <>
          {loss.length > 0 && <span className="proto-sort__loss">Loses {loss.join(" and ")}</span>}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={chosen.length === 0}
            onClick={() => {
              model.remove([...checked])
              setChecked(new Set())
            }}
          >
            {chosen.length === 0 ? "Delete" : `Delete ${plural(chosen.length, "worktree")}`}
          </Button>
        </>
      }
    >
      <div className="proto-sort">
        {GROUPS.map((g) => {
          const rows = model.list.filter((w) => verdictOf(w) === g.verdict)
          if (rows.length === 0) return null
          return (
            <section key={g.verdict} className="proto-sort__group">
              <h2 className="proto-sort__label">
                {g.label} <span className="proto-faint">{rows.length}</span>
              </h2>
              {rows.map((w) => {
                const locked = g.verdict === "inUse"
                return (
                  <label key={w.id} className="proto-sort__row" data-locked={locked || undefined}>
                    <input
                      type="checkbox"
                      checked={checked.has(w.id)}
                      disabled={locked}
                      onChange={() => toggle(w.id)}
                    />
                    <span className="proto-sort__text">
                      <span className="proto-mono proto-cut">{nameOf(w)}</span>
                      <span className="proto-sort__why proto-cut">
                        <span className={lossOf(w).length > 0 ? "proto-loss-text" : undefined}>
                          {reasonOf(w)}
                        </span>
                        {w.issue && !w.issue.open && <> · #{w.issue.number} closed</>}
                        {w.session && <> · {w.session.title}</>}
                      </span>
                    </span>
                    {w.pull ? <PullTile pull={w.pull} /> : <span />}
                    <span className="proto-faint proto-num">{w.activity}</span>
                  </label>
                )
              })}
            </section>
          )
        })}
      </div>
    </Dialog>
  )
}

export const VARIANTS: readonly Variant[] = [
  { name: "Column", place: "sidebar", View: Column },
  { name: "Ledger", place: "main", View: Ledger },
  { name: "Sort", place: "dialog", View: Sort },
]

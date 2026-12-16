import { useState } from "react"
import { Button } from "../core/components/button/button.tsx"
import { Dialog } from "../core/components/dialog/dialog.tsx"
import { Segmented } from "../core/components/segmented/segmented.tsx"
import { Steps } from "../core/components/steps/steps.tsx"
import { lossOf, plural, reasonOf, verdictOf, type Verdict, type Worktree } from "./model.ts"
import {
  IssueHover,
  IssueSummary,
  nameOf,
  PullHover,
  PullSummary,
  PullTile,
} from "./parts.tsx"
import type { Variant, VariantParts } from "./stage.tsx"

const GROUPS: ReadonlyArray<{ verdict: Verdict; label: string }> = [
  { verdict: "canGo", label: "Can go" },
  { verdict: "decide", label: "Needs a decision" },
  { verdict: "inUse", label: "In use" },
]

const canGoIds = (list: readonly Worktree[]) =>
  new Set(list.filter((w) => verdictOf(w) === "canGo").map((w) => w.id))

const lossLine = (chosen: readonly Worktree[]) => {
  const files = chosen.reduce((sum, w) => sum + w.uncommitted, 0)
  const commits = chosen.reduce((sum, w) => sum + w.unpushed, 0)
  const parts = [
    ...(files > 0 ? [plural(files, "uncommitted file")] : []),
    ...(commits > 0 ? [plural(commits, "commit") + " on no other branch"] : []),
  ]
  return parts.length > 0 ? `Loses ${parts.join(" and ")}` : null
}

function useChecked(list: readonly Worktree[]) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => canGoIds(list))
  const toggle = (id: string) =>
    setChecked((all) => {
      const next = new Set(all)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const set = (id: string, on: boolean) =>
    setChecked((all) => {
      const next = new Set(all)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  return { checked, toggle, set, clear: () => setChecked(new Set()) }
}

// The reason, then the issue and the session, each issue a hover card.
function Why({ w }: { w: Worktree }) {
  return (
    <span className="proto-sort__why proto-cut">
      <span className={lossOf(w).length > 0 ? "proto-loss-text" : undefined}>{reasonOf(w)}</span>
      {w.issue && (
        <>
          {" · "}
          <IssueHover issue={w.issue}>
            #{w.issue.number} {w.issue.open ? "open" : "closed"}
          </IssueHover>
        </>
      )}
      {w.session && <> · {w.session.title}</>}
    </span>
  )
}

function DeleteButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Button variant="danger" disabled={count === 0} onClick={onClick}>
      {count === 0 ? "Delete" : `Delete ${plural(count, "worktree")}`}
    </Button>
  )
}

function Sort({ model, onClose }: VariantParts) {
  const c = useChecked(model.list)
  const chosen = model.list.filter((w) => c.checked.has(w.id))
  const loss = lossLine(chosen)
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Worktrees"
      description="The ones that can go are checked. Check the others you no longer need."
      actions={
        <>
          {loss && <span className="proto-sort__loss">{loss}</span>}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <DeleteButton
            count={chosen.length}
            onClick={() => {
              model.remove([...c.checked])
              c.clear()
            }}
          />
        </>
      }
    >
      <div className="proto-sort">
        {GROUPS.map((g) => {
          const rows = model.list.filter((w) => verdictOf(w) === g.verdict)
          if (rows.length === 0) return null
          return (
            <section key={g.verdict}>
              <h2 className="proto-sort__label">
                {g.label} <span className="proto-faint">{rows.length}</span>
              </h2>
              {rows.map((w) => {
                const locked = g.verdict === "inUse"
                return (
                  <label key={w.id} className="proto-sort__row" data-locked={locked || undefined}>
                    <input
                      type="checkbox"
                      checked={c.checked.has(w.id)}
                      disabled={locked}
                      onChange={() => c.toggle(w.id)}
                    />
                    <span className="proto-sort__text">
                      <span className="proto-mono proto-cut">{nameOf(w)}</span>
                      <Why w={w} />
                    </span>
                    {w.pull ? (
                      <PullHover pull={w.pull}>
                        <PullTile pull={w.pull} />
                      </PullHover>
                    ) : (
                      <span />
                    )}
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

function Detail({ w }: { w: Worktree }) {
  const verdict = verdictOf(w)
  return (
    <div className="proto-split__detail">
      <div className="proto-split__name">
        <span className="proto-mono">{nameOf(w)}</span>
        <span className="proto-faint proto-mono proto-small">.worktrees/{w.folder}</span>
      </div>
      <dl className="proto-facts">
        <dt>Session</dt>
        <dd>
          {w.session ? (
            <>
              {w.session.title}
              <span className="proto-faint">
                {" · "}
                {w.session.status === "working" ? "working" : w.session.tab ? "tab open" : "no tab"}
              </span>
            </>
          ) : (
            <span className="proto-faint">None</span>
          )}
        </dd>
        <dt>Uncommitted</dt>
        <dd className={w.uncommitted > 0 ? undefined : "proto-faint"}>
          {w.uncommitted > 0 ? plural(w.uncommitted, "file") : "Nothing"}
        </dd>
        <dt>Not in main</dt>
        <dd className={w.ahead > 0 ? undefined : "proto-faint"}>
          {w.ahead > 0 ? plural(w.ahead, "commit") : "Nothing"}
          {w.unpushed > 0 && <span className="proto-faint"> · {w.unpushed} on no other branch</span>}
        </dd>
        <dt>Activity</dt>
        <dd>{w.activity === "now" ? "Now" : `${w.activity} ago`}</dd>
      </dl>
      {w.pull && <PullSummary pull={w.pull} />}
      {w.issue && <IssueSummary issue={w.issue} />}
      {verdict !== "decide" && (
        <p className="proto-faint proto-small">
          {verdict === "inUse"
            ? `${reasonOf(w)}: it cannot be deleted now.`
            : "Clean and merged: the automatic cleanup would delete it."}
        </p>
      )}
    </div>
  )
}

function Split({ model, onClose }: VariantParts) {
  const c = useChecked(model.list)
  const [shown, setShown] = useState(
    () => model.list.find((w) => verdictOf(w) === "decide")?.id ?? model.list[0]?.id,
  )
  const chosen = model.list.filter((w) => c.checked.has(w.id))
  const loss = lossLine(chosen)
  const detail = model.list.find((w) => w.id === shown) ?? model.list[0]
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Worktrees"
      actions={
        <>
          {loss && <span className="proto-sort__loss">{loss}</span>}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <DeleteButton
            count={chosen.length}
            onClick={() => {
              model.remove([...c.checked])
              c.clear()
            }}
          />
        </>
      }
    >
      <div className="proto-split">
        <div className="proto-split__list">
          {GROUPS.map((g) => {
            const rows = model.list.filter((w) => verdictOf(w) === g.verdict)
            if (rows.length === 0) return null
            return (
              <section key={g.verdict}>
                <h2 className="proto-sort__label">
                  {g.label} <span className="proto-faint">{rows.length}</span>
                </h2>
                {rows.map((w) => {
                  const locked = g.verdict === "inUse"
                  return (
                    <label
                      key={w.id}
                      className="proto-split__row"
                      data-locked={locked || undefined}
                      data-shown={w.id === detail?.id || undefined}
                      onPointerEnter={() => setShown(w.id)}
                      onFocus={() => setShown(w.id)}
                    >
                      <input
                        type="checkbox"
                        checked={c.checked.has(w.id)}
                        disabled={locked}
                        onChange={() => c.toggle(w.id)}
                      />
                      <span className="proto-sort__text">
                        <span className="proto-mono proto-cut">{nameOf(w)}</span>
                        <span className="proto-sort__why proto-cut">
                          <span className={lossOf(w).length > 0 ? "proto-loss-text" : undefined}>
                            {reasonOf(w)}
                          </span>
                        </span>
                      </span>
                      <span className="proto-split__end">
                        {w.pull && <PullTile pull={w.pull} />}
                        <span className="proto-faint proto-num proto-split__age">{w.activity}</span>
                      </span>
                    </label>
                  )
                })}
              </section>
            )
          })}
        </div>
        {detail && <Detail w={detail} />}
      </div>
    </Dialog>
  )
}

type Choice = "keep" | "delete"

function Steps3({ model, onClose }: VariantParts) {
  const c = useChecked(model.list)
  const [step, setStep] = useState(0)
  const canGo = model.list.filter((w) => verdictOf(w) === "canGo")
  const decide = model.list.filter((w) => verdictOf(w) === "decide")
  const inUse = model.list.filter((w) => verdictOf(w) === "inUse")
  const chosen = model.list.filter((w) => c.checked.has(w.id))
  const loss = lossLine(chosen)
  const steps = [
    { label: "Can go", done: step > 0 },
    { label: "Needs a decision", done: step > 1 },
    { label: "Confirm", done: false },
  ]
  const tile = (w: Worktree) =>
    w.pull ? (
      <PullHover pull={w.pull}>
        <PullTile pull={w.pull} />
      </PullHover>
    ) : (
      <span />
    )
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Worktrees"
      actions={
        <>
          {step === 2 && loss && <span className="proto-sort__loss">{loss}</span>}
          {step === 0 ? (
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          {step < 2 ? (
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              Next
            </Button>
          ) : (
            <DeleteButton
              count={chosen.length}
              onClick={() => {
                model.remove([...c.checked])
                c.clear()
                setStep(0)
              }}
            />
          )}
        </>
      }
    >
      <div className="proto-steps">
        <Steps label="Cleanup steps" steps={steps} current={step} onSelect={setStep} />
        {step === 0 && (
          <>
            <p className="proto-steps__lead">
              {plural(canGo.length, "worktree")} {canGo.length === 1 ? "is" : "are"} clean and
              merged, or never got a commit. Uncheck any you want to keep.
            </p>
            {canGo.map((w) => (
              <label key={w.id} className="proto-sort__row">
                <input
                  type="checkbox"
                  checked={c.checked.has(w.id)}
                  onChange={() => c.toggle(w.id)}
                />
                <span className="proto-sort__text">
                  <span className="proto-mono proto-cut">{nameOf(w)}</span>
                  <Why w={w} />
                </span>
                {tile(w)}
                <span className="proto-faint proto-num">{w.activity}</span>
              </label>
            ))}
          </>
        )}
        {step === 1 && (
          <>
            <p className="proto-steps__lead">
              These hold work that is not merged. Each one stays unless you pick Delete.
            </p>
            {decide.map((w) => (
              <div key={w.id} className="proto-steps__row">
                <span className="proto-sort__text">
                  <span className="proto-mono proto-cut">{nameOf(w)}</span>
                  <Why w={w} />
                </span>
                {tile(w)}
                <Segmented<Choice>
                  label={`Keep or delete ${nameOf(w)}`}
                  options={[
                    { value: "keep", label: "Keep" },
                    { value: "delete", label: "Delete" },
                  ]}
                  value={c.checked.has(w.id) ? "delete" : "keep"}
                  onChange={(value) => c.set(w.id, value === "delete")}
                />
              </div>
            ))}
            {inUse.length > 0 && (
              <p className="proto-faint proto-small">
                {plural(inUse.length, "worktree")} in use {inUse.length === 1 ? "is" : "are"} left
                out: {inUse.map(nameOf).join(", ")}.
              </p>
            )}
          </>
        )}
        {step === 2 &&
          (chosen.length === 0 ? (
            <p className="proto-steps__lead">Nothing to delete. Go back to pick worktrees.</p>
          ) : (
            <>
              <p className="proto-steps__lead">
                Their local branches go too; branches on GitHub stay.
              </p>
              <ul className="proto-loss">
                {chosen.map((w) => (
                  <li key={w.id}>
                    <span className="proto-mono">{nameOf(w)}</span>
                    <span className="proto-loss__what">
                      {lossOf(w).length > 0 ? lossOf(w).join(", ") : "Nothing lost"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ))}
      </div>
    </Dialog>
  )
}

export const VARIANTS: readonly Variant[] = [
  { name: "Sort", place: "dialog", View: Sort },
  { name: "Split", place: "dialog", View: Split },
  { name: "Steps", place: "dialog", View: Steps3 },
]

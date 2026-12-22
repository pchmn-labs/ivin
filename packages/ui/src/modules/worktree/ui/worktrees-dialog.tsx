import {
  Button,
  Checkbox,
  CodeBlock,
  Dialog,
  EmptyMessage,
  ErrorMessage,
  Icon,
  IconButton,
  LoadingRows,
  RelativeTime,
} from "@ivin/kit"
import { relativeTime } from "@ivin/kit/relative-time/relative-time-rule.ts"
import { useNow } from "@ivin/kit/relative-time/use-now.ts"
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react"
import { StatusTile } from "../../../core/components/status-tile/status-tile.tsx"
import { useWorktreesDialog, type WorktreesDialogModel } from "../hooks/use-worktrees-dialog.ts"
import { keptMessage } from "../rules/kept-message.ts"
import { linkNumber, pullRequestLook } from "../rules/link-look.ts"
import {
  canBeChecked,
  isRead,
  type ListedWorktree,
  lossParts,
  nameOf,
  plural,
  reasonOf,
  totalLoss,
} from "../rules/worktree-row.ts"
import { WorktreeDetail } from "./worktree-detail.tsx"
import "./worktrees-dialog.css"

const ORIGIN_NOT_REACHED =
  "Could not reach origin. Branches merged since the last fetch may be missing."

const keptMessageOf = (model: WorktreesDialogModel, { path }: ListedWorktree) => {
  const kept = model.kept.get(path)
  return kept === undefined ? null : keptMessage(kept.reason, kept.agreed, kept.worktree)
}

function Row({ model, worktree }: { model: WorktreesDialogModel; worktree: ListedWorktree }) {
  const kept = keptMessageOf(model, worktree)
  const checkable = canBeChecked(worktree)
  const [pull] = isRead(worktree) ? worktree.pullRequests : []
  const look = pull && pullRequestLook(pull)
  const textId = useId()
  const isShown = worktree.path === model.shown?.path
  return (
    <label
      className="iv-worktree-row"
      data-testid="worktree-row"
      data-shown={isShown || undefined}
      data-locked={!checkable || undefined}
      onPointerMove={() => !isShown && model.show(worktree.path)}
    >
      <Checkbox
        labelledBy={textId}
        checked={model.isChecked(worktree)}
        locked={!checkable || model.deleting}
        tabIndex={isShown ? 0 : -1}
        onFocus={() => model.show(worktree.path)}
        onChange={() => model.toggle(worktree)}
      />
      <span className="iv-worktree-row__text" id={textId}>
        <span className="iv-worktree-row__name">{nameOf(worktree)}</span>
        {kept === null ? (
          <span
            className="iv-worktree-row__reason"
            data-loses={(isRead(worktree) && lossParts(worktree.loss).length > 0) || undefined}
          >
            {reasonOf(worktree)}
          </span>
        ) : (
          <span className="iv-worktree-row__reason" data-kept>
            <Icon name="circle-alert" size={12} />
            {kept.short}
          </span>
        )}
      </span>
      {pull && look && (
        <StatusTile
          icon={look.icon}
          tone={look.tone}
          label={`${linkNumber(pull.url)} ${look.label}`}
        />
      )}
      <span className="iv-worktree-row__age">
        {isRead(worktree) && worktree.lastActivityAt !== null && (
          <RelativeTime at={worktree.lastActivityAt} />
        )}
      </span>
    </label>
  )
}

function Group({ label, rows }: { label: string; rows: ReadonlyArray<ReactNode> }) {
  if (rows.length === 0) return null
  return (
    <div role="group" aria-label={label}>
      <h3 className="iv-worktrees__group">
        {label} <span className="iv-worktrees__count">{rows.length}</span>
      </h3>
      {rows}
    </div>
  )
}

const STEPS: Readonly<Record<string, (at: number, last: number) => number>> = {
  ArrowDown: (at, last) => Math.min(at + 1, last),
  ArrowUp: (at) => Math.max(at - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
}

const moveInList = (event: KeyboardEvent<HTMLDivElement>) => {
  const boxes = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=checkbox]")]
  const at = boxes.indexOf(document.activeElement as HTMLElement)
  const step = STEPS[event.key]
  if (at < 0 || step === undefined) return
  event.preventDefault()
  boxes[step(at, boxes.length - 1)]?.focus()
}

function List({ model }: { model: WorktreesDialogModel }) {
  return (
    <div className="iv-worktrees__list" onKeyDown={moveInList}>
      {model.sections.map(({ label, worktrees }) => (
        <Group
          key={label}
          label={label}
          rows={worktrees.map((worktree) => (
            <Row key={worktree.path} model={model} worktree={worktree} />
          ))}
        />
      ))}
    </div>
  )
}

function UpdatedAt({ at }: { at: number }) {
  const ago = relativeTime(at, useNow(30_000))
  return `Updated ${ago === "now" ? "just now" : `${ago} ago`}`
}

function Updated({ model }: { model: WorktreesDialogModel }) {
  const { fetching, readAt } = model
  return (
    <div className="iv-worktrees__updated">
      <span role="status">
        {fetching && model.loaded && "Fetching origin…"}
        {!fetching && readAt !== null && <UpdatedAt at={readAt.epochMilliseconds} />}
      </span>
      {/* Never disabled, which would drop the keyboard's focus. */}
      <IconButton
        icon={fetching ? "loader" : "restart"}
        label="Refresh"
        size="sm"
        onClick={model.refresh}
      />
    </div>
  )
}

function Body({ model, projectPath }: { model: WorktreesDialogModel; projectPath: string }) {
  if (!model.loaded && model.failure === null) return <LoadingRows label="Loading worktrees" />
  if (model.shown === undefined && model.failure === null)
    return (
      <EmptyMessage>
        This project has no worktree. Start a session in a new worktree and it shows here.
      </EmptyMessage>
    )
  if (model.shown === undefined) return null
  return (
    <div className="iv-worktrees__columns">
      <List model={model} />
      <WorktreeDetail
        worktree={model.shown}
        projectPath={projectPath}
        kept={keptMessageOf(model, model.shown)}
      />
    </div>
  )
}

export function WorktreesDialog({
  projectPath,
  open,
  onClose,
}: {
  projectPath: string
  open: boolean
  onClose: () => void
}) {
  const model = useWorktreesDialog(projectPath, onClose)
  const cancel = useRef<HTMLSpanElement>(null)
  const loss = lossParts(totalLoss(model.chosen))
  const count = model.chosen.length
  const failed = model.failure !== null || model.originFailed
  const body = useRef<HTMLDivElement>(null)
  const cancelButton = () => cancel.current?.querySelector("button") ?? null
  const wasDeleting = useRef(false)
  // The control the user pressed may be gone or disabled: the keyboard stays in the dialog.
  useEffect(() => {
    const ended = wasDeleting.current && !model.deleting
    wasDeleting.current = model.deleting
    if (!open) return
    if (ended) body.current?.querySelector<HTMLElement>("[role=checkbox][tabindex='0']")?.focus()
    else if (document.activeElement === document.body) cancelButton()?.focus()
  }, [open, failed, model.deleting])
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && model.leave()}
      title="Worktrees"
      initialFocus={cancelButton}
      actions={
        <>
          <span className="iv-worktrees__loss" role="status">
            {loss.length > 0 && `Loses ${loss.join(" and ")}`}
          </span>
          <span ref={cancel}>
            <Button variant="secondary" onClick={model.leave}>
              Cancel
            </Button>
          </span>
          <Button variant="danger" disabled={count === 0 || model.deleting} onClick={model.remove}>
            {model.deleting
              ? "Deleting…"
              : count === 0
                ? "Delete"
                : `Delete ${plural(count, "worktree")}`}
          </Button>
        </>
      }
    >
      <div className="iv-worktrees" ref={body}>
        {/* Retry, in the message, takes its place. */}
        {!failed && <Updated model={model} />}
        {model.failure !== null ? (
          <>
            <ErrorMessage message={model.failure.text} onRetry={model.refresh} />
            {model.failure.gitMessage !== null && <CodeBlock text={model.failure.gitMessage} />}
          </>
        ) : (
          model.originFailed && (
            <ErrorMessage message={ORIGIN_NOT_REACHED} onRetry={model.refresh} />
          )
        )}
        <Body model={model} projectPath={projectPath} />
      </div>
    </Dialog>
  )
}

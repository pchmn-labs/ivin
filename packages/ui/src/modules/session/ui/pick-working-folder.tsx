import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { WorkingFolderChoice } from "@ivin/contracts/session"
import type { ActionFailure, PickWorkingFolderProps } from "@ivin/plugin-api/ui"
import { Cause, Exit } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useId, useRef, useState } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Icon, type IconName } from "../../../core/components/icon/icon.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { newWorktreeBaseOf, worktreesOf } from "../../worktree/atoms/list-worktrees.ts"
import { sessionsOf } from "../atoms/list-sessions.ts"
import { pickWorkingFolderAtom } from "../atoms/pick-working-folder.ts"
import { useConfirmClosingViews } from "../../view/hooks/use-confirm-closing-views.ts"
import { listWorktreesFailure, pickWorkingFolderFailure } from "../rules/failure-message.ts"
import { contractSession } from "../rules/plugin-session.ts"
import { folderName, newBranchLabel } from "../rules/session-location.ts"
import "./pick-working-folder.css"

const COLLAPSED_WORKTREES = 2

interface Option {
  readonly id: string
  readonly choice: WorkingFolderChoice
  readonly icon: IconName
  readonly label: string
  readonly description: string
  readonly mono: boolean
}

export function PickWorkingFolder(props: PickWorkingFolderProps) {
  const session = contractSession(props.session)
  const { projectPath } = session
  const worktreesAtom = worktreesOf(projectPath)
  const listedWorktrees = useAtomValue(worktreesAtom)
  const worktrees = AsyncResult.getOrElse(listedWorktrees, () => [])
  const refreshWorktrees = useAtomRefresh(worktreesAtom)
  const base = AsyncResult.getOrElse(useAtomValue(newWorktreeBaseOf(projectPath)), () => null)
  const sessions = useAtomValue(sessionsOf(projectPath).items)
  const pick = useAtomSet(pickWorkingFolderAtom, { mode: "promiseExit" })
  const confirmClosingViews = useConfirmClosingViews(session.id)
  const [chosen, setChosen] = useState("new_worktree")
  const [showAll, setShowAll] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<ActionFailure | null>(null)
  const fieldset = useRef<HTMLFieldSetElement>(null)
  const noteId = useId()

  // The list was read when the project opened; worktrees may have come and gone since.
  useEffect(refreshWorktrees, [refreshWorktrees])
  useEffect(() => {
    fieldset.current?.querySelector<HTMLInputElement>("input:checked")?.focus()
  }, [])
  useEffect(() => {
    // The "+N more" button unmounts with focus on it.
    if (showAll) fieldset.current?.querySelector<HTMLInputElement>("input:checked")?.focus()
  }, [showAll])

  const usedBy = (path: string) =>
    sessions.find((other) => other.id !== session.id && other.workingFolder === path)?.title
  const fixed: Option[] = [
    {
      id: "new_worktree",
      choice: { kind: "new_worktree" },
      icon: "plus",
      label: "New worktree",
      description: `${newBranchLabel(base, null)}, under .worktrees/.`,
      mono: false,
    },
    {
      id: "checkout",
      choice: { kind: "checkout" },
      icon: "folder",
      label: "Current checkout",
      description: `In ${projectPath}, beside your own changes.`,
      mono: false,
    },
  ]
  const existing: Option[] = worktrees
    .filter((worktree) => worktree.path !== session.workingFolder)
    .map((worktree) => {
      const user = usedBy(worktree.path)
      return {
        id: worktree.path,
        choice: { kind: "existing_worktree", path: worktree.path },
        icon: "worktree",
        label: worktree.branch ?? folderName(worktree.path),
        description: user === undefined ? "No other session uses it." : `Shared with "${user}".`,
        mono: true,
      }
    })
  const selected = [...fixed, ...existing].find((option) => option.id === chosen) ?? fixed[0]!
  const collapsible = existing.length > COLLAPSED_WORKTREES + 1
  const shownExisting = collapsible && !showAll ? existing.slice(0, COLLAPSED_WORKTREES) : existing
  const hiddenCount = existing.length - shownExisting.length

  const submit = async () => {
    if (pending) return
    if (!(await confirmClosingViews())) return
    setPending(true)
    setFailure(null)
    void pick({ projectPath, sessionId: session.id, workingFolder: selected.choice }).then(
      (exit) => {
        setPending(false)
        if (Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)) return
        setFailure(pickWorkingFolderFailure(Cause.squash(exit.cause)))
      },
    )
  }

  const chip = (option: Option) => (
    <label
      key={option.id}
      className="iv-pick-working-folder__chip"
      data-checked={option.id === selected.id || undefined}
      data-mono={option.mono || undefined}
    >
      <input
        type="radio"
        name={`working-folder-${session.id}`}
        className="iv-visually-hidden"
        checked={option.id === selected.id}
        disabled={pending}
        aria-describedby={option.id === selected.id ? noteId : undefined}
        onChange={(event) => {
          setChosen(option.id)
          // Focus only reveals the 1px hidden radio, not the whole chip.
          event.currentTarget.closest("label")?.scrollIntoView({ block: "nearest" })
        }}
      />
      <Icon name={option.icon} size={12} />
      <span className="iv-pick-working-folder__chip-label" title={option.label}>
        {option.label}
      </span>
    </label>
  )

  return (
    <form
      className="iv-pick-working-folder"
      data-testid="pick-working-folder"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <Text weight="semibold" title={session.workingFolder}>
        This session's worktree was deleted. Where should the agent continue?
      </Text>
      <fieldset
        ref={fieldset}
        className="iv-pick-working-folder__options"
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return
          // A radio does not submit its form on Enter.
          event.preventDefault()
          void submit()
        }}
      >
        <legend className="iv-visually-hidden">Working folder</legend>
        {fixed.map(chip)}
        {shownExisting.map(chip)}
        {hiddenCount > 0 && (
          <button
            type="button"
            className="iv-pick-working-folder__more"
            onClick={() => setShowAll(true)}
          >
            +{hiddenCount} more
          </button>
        )}
      </fieldset>
      {AsyncResult.isFailure(listedWorktrees) && (
        <div
          className="iv-pick-working-folder__alert"
          data-testid="pick-working-folder-worktrees-alert"
        >
          <ErrorMessage message={listWorktreesFailure} onRetry={refreshWorktrees} />
        </div>
      )}
      {failure && (
        <div className="iv-pick-working-folder__alert" data-testid="pick-working-folder-alert">
          <ErrorMessage
            message={failure.text}
            {...(failure.retryable && { onRetry: () => void submit() })}
          />
        </div>
      )}
      <div className="iv-pick-working-folder__foot">
        <div id={noteId} className="iv-pick-working-folder__note">
          <Text size="xs" tone="muted" truncate title={selected.description}>
            {selected.description}
          </Text>
        </div>
        <Button type="submit" variant="primary" disabled={pending}>
          {selected.choice.kind === "new_worktree" ? "Create and continue" : "Continue here"}
        </Button>
      </div>
    </form>
  )
}

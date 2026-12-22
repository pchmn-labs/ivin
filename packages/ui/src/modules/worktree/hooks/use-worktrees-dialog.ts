import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import type {
  WorktreeDeletion,
  WorktreeLoss,
  WorktreeState,
  WorktreeStates,
} from "@ivin/contracts/worktree"
import { Cause, Exit } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { useRef, useState } from "react"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { deleteWorktreesAtom } from "../atoms/delete-worktrees.ts"
import { makeWorktreeStates } from "../atoms/list-worktree-states.ts"
import { listStatesFailure } from "../rules/list-states-failure.ts"
import type { KeptReason } from "../rules/kept-message.ts"
import { canBeChecked, groupOf, isRead, type ListedWorktree } from "../rules/worktree-row.ts"

export interface KeptWorktree {
  readonly reason: KeptReason
  readonly agreed: WorktreeLoss
  readonly worktree: WorktreeState
}

const lastActivity = (worktree: ListedWorktree) =>
  isRead(worktree) ? (worktree.lastActivityAt?.epochMilliseconds ?? 0) : 0

const GROUPS = [
  { group: "canGo", label: "Can go" },
  { group: "decide", label: "Needs a decision" },
  { group: "inUse", label: "In use" },
] as const

// `close` is called when nothing is left to do.
export function useWorktreesDialog(projectPath: string, close: () => void) {
  const [statesAtom] = useState(() => makeWorktreeStates(projectPath))
  const result = useAtomValue(statesAtom)
  const readAgain = useAtomRefresh(statesAtom)
  const runDeletion = useAtomSet(deleteWorktreesAtom, { mode: "promiseExit" })
  const interruptDeletion = useAtomSet(deleteWorktreesAtom)

  // What the user checked or unchecked; until the first refresh, the others follow their group.
  const [picks, setPicks] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [followGroups, setFollowGroups] = useState(true)
  const [kept, setKept] = useState<ReadonlyMap<string, KeptWorktree>>(new Map())
  // A list read before a deletion can arrive after it.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  // The list a refresh replaces: what the deletions left on it holds until the new one arrives.
  const [replaced, setReplaced] = useState<WorktreeStates | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [shownPath, setShownPath] = useState<string | null>(null)
  const closed = useRef(false)

  const states = AsyncResult.getOrElse(result, () => null)
  const fetching = result.waiting || AsyncResult.isInitial(result)
  if (replaced !== null && states !== replaced) {
    setReplaced(null)
    setKept(new Map())
    setGone(new Set())
  }
  const list = (states?.worktrees ?? [])
    .filter(({ path }) => !gone.has(path))
    .map((worktree): ListedWorktree => kept.get(worktree.path)?.worktree ?? worktree)
    .toSorted((a, b) => lastActivity(b) - lastActivity(a))

  const isPicked = (worktree: ListedWorktree) =>
    picks.get(worktree.path) ?? (followGroups && groupOf(worktree) === "canGo")
  const chosen = list.filter(canBeChecked).filter(isPicked)
  const pickOnly = (paths: ReadonlySet<string>) => {
    setPicks(new Map([...paths].map((path) => [path, true])))
    setFollowGroups(false)
  }

  const refresh = () => {
    if (fetching || deleting) return
    pickOnly(new Set(list.filter(isPicked).map(({ path }) => path)))
    setReplaced(states)
    readAgain()
  }

  const remove = async () => {
    if (deleting || chosen.length === 0) return
    setDeleting(true)
    setKept(new Map())
    // Frozen, so that a list still being read does not check another worktree meanwhile.
    pickOnly(new Set(list.filter(isPicked).map(({ path }) => path)))
    const left = new Map(chosen.map((worktree) => [worktree.path, worktree]))
    const keptNow = new Map<string, KeptWorktree>()
    const keep = (worktree: WorktreeState, reason: KeptReason, now: WorktreeState | null) =>
      keptNow.set(worktree.path, { reason, agreed: worktree.loss, worktree: now ?? worktree })
    const onAnswer = (answer: WorktreeDeletion) => {
      const worktree = left.get(answer.path)
      if (worktree === undefined) return
      left.delete(answer.path)
      if (answer.branchesKept.length > 0)
        notify({
          message:
            answer._tag === "kept"
              ? `Only part of the worktree was deleted, and git kept its branch ${answer.branchesKept[0]}.`
              : `The worktree was deleted, but git kept its branch ${answer.branchesKept[0]}.`,
        })
      if (answer._tag === "kept") {
        keep(worktree, answer.reason, answer.worktree)
        setKept(new Map(keptNow))
        return
      }
      setGone((all) => new Set(all).add(answer.path))
      if (answer.folderLeft)
        notify({
          message: `The worktree was deleted, but some of its files could not be. They are in ${answer.path}.`,
        })
    }
    const exit = await runDeletion({ projectPath, worktrees: chosen, onAnswer })
    if (closed.current) return
    if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
      for (const worktree of left.values()) keep(worktree, { _tag: "failed" }, null)
    setDeleting(false)
    setKept(keptNow)
    const [first] = keptNow.keys()
    if (first === undefined) return leave()
    setShownPath(first)
  }

  const leave = () => {
    closed.current = true
    // The server finishes the worktree it is deleting, and leaves the others.
    interruptDeletion(Atom.Interrupt)
    close()
  }

  const isKept = ({ path }: ListedWorktree) => kept.has(path)
  // As the dialog lists them; among the kept ones, those that can be deleted again come first.
  const sections = [
    {
      label: "Not deleted",
      worktrees: list
        .filter(isKept)
        .toSorted((a, b) => Number(canBeChecked(b)) - Number(canBeChecked(a))),
    },
    ...GROUPS.map(({ group, label }) => ({
      label,
      worktrees: list.filter((worktree) => !isKept(worktree) && groupOf(worktree) === group),
    })),
  ]
  const shown =
    list.find(({ path }) => path === shownPath) ?? sections.flatMap(({ worktrees }) => worktrees)[0]

  return {
    sections,
    loaded: states !== null,
    readAt: states?.readAt ?? null,
    fetching,
    originFailed: !fetching && states?.fetch === "failed",
    failure:
      !fetching && AsyncResult.isFailure(result)
        ? listStatesFailure(Cause.squash(result.cause))
        : null,
    kept,
    chosen,
    deleting,
    shown,
    show: setShownPath,
    isChecked: (worktree: ListedWorktree) => canBeChecked(worktree) && isPicked(worktree),
    toggle: (worktree: ListedWorktree) => {
      if (deleting || !canBeChecked(worktree)) return
      setPicks((all) => new Map(all).set(worktree.path, !isPicked(worktree)))
    },
    refresh,
    remove: () => void remove(),
    leave,
  }
}

export type WorktreesDialogModel = ReturnType<typeof useWorktreesDialog>

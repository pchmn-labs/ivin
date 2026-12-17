import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { ActionFailure, AllChangesProps } from "@ivin/plugin-api/ui"
import { Cause, Exit } from "effect"
import type { EditorView } from "@codemirror/view"
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { Chips } from "../../../core/components/chips/chips.tsx"
import { EmptyMessage } from "../../../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Tooltip } from "../../../core/components/tooltip/tooltip.tsx"
import { useCommandHandlers } from "../../command/hooks/use-command-handler.ts"
import { useKeyHint } from "../../keybinding/hooks/use-key-hint.ts"
import { emptyDraft } from "../../session/rules/draft.ts"
import { sendFailureOf } from "../../session/atoms/send-failure.ts"
import { sendMessageAtom } from "../../session/atoms/send-message.ts"
import { openSessionsAtom } from "../../session/atoms/open-sessions.ts"
import { addReviewCommentAtom } from "../atoms/add-review-comment.ts"
import { clearReviewCommentsAtom } from "../atoms/clear-review-comments.ts"
import { reviewCommentsOf } from "../atoms/list-review-comments.ts"
import { removeReviewCommentAtom } from "../atoms/remove-review-comment.ts"
import { updateReviewCommentAtom } from "../atoms/update-review-comment.ts"
import {
  addReviewCommentFailure,
  clearReviewCommentsFailure,
  removeReviewCommentFailure,
  updateReviewCommentFailure,
} from "../rules/failure-message.ts"
import { reviewMessage, type ReviewDraft } from "../rules/review-message.ts"
import { adjacentFile } from "../rules/adjacent-file.ts"
import { firstChangedRow } from "../rules/review-anchor.ts"
import { placeCaret, placeCaretOnRow, selectedRows } from "../adapters/review-extension.ts"
import {
  ChangedFileDiff,
  composingOf,
  type Composing,
  type FileAnchors,
  type ReviewActions,
} from "./changed-file-diff.tsx"
import { DraftCard } from "./draft-card.tsx"
import { DraftEditor } from "./draft-editor.tsx"
import { fileName } from "../../file/rules/file-name.ts"
import type { ReviewComment } from "@ivin/contracts/review-comment"
import "./all-changes.css"

const NO_DRAFTS: ReadonlyArray<ReviewComment> = []
// How far past the view, in view heights, a file's diff is drawn before it scrolls in.
const AHEAD = "100%"
// Further than AHEAD, so a file scrolled back and forth near the edge is not drawn again and again.
const KEEP = "300%"
const drawKey = (kind: string, path: string) => `${kind}\n${path}`

export function AllChanges({
  sessionId,
  workingFolder,
  kind,
  paths,
  kinds,
  empty,
  onKindChange,
  onOpenFile,
}: AllChangesProps & { workingFolder: string }) {
  const comments = useAtomValue(reviewCommentsOf(sessionId).items)
  const session = useAtomValue(openSessionsAtom).find((s) => s.id === sessionId)
  const add = useAtomSet(addReviewCommentAtom, { mode: "promiseExit" })
  const update = useAtomSet(updateReviewCommentAtom, { mode: "promiseExit" })
  const remove = useAtomSet(removeReviewCommentAtom, { mode: "promiseExit" })
  const clear = useAtomSet(clearReviewCommentsAtom, { mode: "promiseExit" })
  const sendMessage = useAtomSet(sendMessageAtom, { mode: "promiseExit" })
  const registry = useContext(RegistryContext)
  const [composing, setComposing] = useState<Composing | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [anchors, setAnchors] = useState<ReadonlyMap<string, FileAnchors>>(new Map())
  const [problem, setProblem] = useState<{
    readonly failure: ActionFailure
    readonly retry: () => void
  } | null>(null)

  const views = useRef(new Map<string, EditorView>())
  const reportView = useCallback((path: string, view: EditorView | null) => {
    if (view !== null) views.current.set(path, view)
    else if (views.current.get(path)?.dom.isConnected !== true) views.current.delete(path)
  }, [])
  const [focus, setFocus] = useState<"outside" | "inside" | "diff">("outside")
  const root = useRef<HTMLDivElement>(null)
  const syncFocus = () => {
    const active = document.activeElement
    setFocus(
      active === null || !root.current?.contains(active)
        ? "outside"
        : active.classList.contains("cm-content")
          ? "diff"
          : "inside",
    )
  }
  // The caret's place before a comment the keyboard started, where it goes back once it closes.
  const returnTo = useRef<{ readonly path: string; readonly pos: number } | null>(null)

  const [noDiff, setNoDiff] = useState<ReadonlySet<string>>(() => new Set())
  const reportNoDiff = useCallback((path: string, shown: boolean) => {
    setNoDiff((current) => {
      if (current.has(path) === shown) return current
      const next = new Set(current)
      if (shown) next.add(path)
      else next.delete(path)
      return next
    })
  }, [])
  const report = useCallback((path: string, entry: FileAnchors | null) => {
    setAnchors((current) => {
      if (entry === null ? !current.has(path) : current.get(path) === entry) return current
      const next = new Map(current)
      if (entry === null) next.delete(path)
      else next.set(path, entry)
      return next
    })
  }, [])

  const shown = useMemo(() => comments.filter((comment) => comment.kind === kind), [comments, kind])
  const shownByPath = useMemo(() => {
    const byPath = new Map<string, ReviewComment[]>()
    for (const comment of shown)
      byPath.set(comment.path, [...(byPath.get(comment.path) ?? []), comment])
    return byPath
  }, [shown])
  const [drawn, setDrawn] = useState<ReadonlySet<string>>(() => new Set())
  const draw = useCallback(
    (keys: ReadonlyArray<string>) =>
      setDrawn((current) =>
        keys.every((key) => current.has(key)) ? current : new Set([...current, ...keys]),
      ),
    [],
  )
  // A file with drafts is drawn at once: Send review needs where each draft sits in its diff.
  const isDrawn = (path: string) => drawn.has(drawKey(kind, path)) || shownByPath.has(path)
  // Kept drawn once its last draft goes, so its view and caret stay.
  useEffect(() => {
    draw([...shownByPath.keys()].map((path) => drawKey(kind, path)))
  }, [shownByPath, kind, draw])
  // The height a file had when it went back to a placeholder, which keeps it so nothing below moves.
  const heights = useRef(new Map<string, number>())
  const keepDrawn = useRef<(path: string) => boolean>(() => true)
  const undraw = useCallback((away: ReadonlyMap<string, number>) => {
    for (const [key, height] of away) heights.current.set(key, height)
    setDrawn((current) => new Set([...current].filter((key) => !away.has(key))))
  }, [])
  // A file drawn again inherits it while its diff loads.
  const keepHeight = (element: HTMLElement) => {
    const height = heights.current.get(element.dataset["drawKey"]!)
    if (height !== undefined)
      element.style.setProperty("--iv-all-changes-file-height", `${height}px`)
  }
  const far = useRef<IntersectionObserver | null>(null)
  const watchDrawn = useCallback(
    (element: HTMLElement | null) => {
      if (element === null) return
      keepHeight(element)
      far.current ??= new IntersectionObserver(
        (entries) => {
          const away = new Map<string, number>()
          for (const entry of entries) {
            const target = entry.target as HTMLElement
            if (entry.isIntersecting || target.contains(document.activeElement)) continue
            if (keepDrawn.current(target.dataset["path"]!)) continue
            away.set(target.dataset["drawKey"]!, entry.boundingClientRect.height)
          }
          if (away.size > 0) undraw(away)
        },
        { root: element.closest(".iv-all-changes__scroll"), rootMargin: `${KEEP} 0px` },
      )
      far.current.observe(element)
      return () => far.current?.unobserve(element)
    },
    [undraw],
  )
  const near = useRef<IntersectionObserver | null>(null)
  const watchUndrawn = useCallback(
    (element: HTMLElement | null) => {
      if (element === null) return
      keepHeight(element)
      near.current ??= new IntersectionObserver(
        (entries) => {
          const keys = entries
            .filter((entry) => entry.isIntersecting)
            .map((entry) => (entry.target as HTMLElement).dataset["drawKey"]!)
          if (keys.length > 0) draw(keys)
        },
        { root: element.closest(".iv-all-changes__scroll"), rootMargin: `${AHEAD} 0px` },
      )
      near.current.observe(element)
      return () => near.current?.unobserve(element)
    },
    [draw],
  )
  const editingPath = editing === null ? null : (shown.find((c) => c.id === editing)?.path ?? null)
  const inList = useMemo(() => new Set(paths), [paths])
  const gone = useMemo(
    () => [...new Set(shown.filter((c) => !inList.has(c.path)).map((c) => c.path))],
    [shown, inList],
  )
  const isOutdated = (comment: (typeof comments)[number]) => {
    const entry = anchors.get(comment.path)
    return (
      !inList.has(comment.path) || (entry !== undefined && entry.anchors.get(comment.id) == null)
    )
  }
  const outdatedCount = shown.filter(isOutdated).length

  const live = useRef({ sessionId, kind, add, update, remove, onOpenFile })
  useEffect(() => {
    live.current = { sessionId, kind, add, update, remove, onOpenFile }
  })
  const openFile = useCallback((path: string) => live.current.onOpenFile(path), [])
  // Stable across renders, so a file whose own props did not change skips its render.
  const actions = useMemo((): ReviewActions => {
    const removeDraft = (id: string) => {
      setProblem(null)
      void live.current.remove({ sessionId: live.current.sessionId, id }).then((exit) => {
        if (Exit.isFailure(exit))
          setProblem({ failure: removeReviewCommentFailure(), retry: () => removeDraft(id) })
      })
    }
    return {
      compose: (next) => {
        returnTo.current = null
        setEditing(null)
        setComposing(next)
      },
      edit: (id) => {
        returnTo.current = null
        setComposing(null)
        setEditing(id)
      },
      cancel: () => {
        setComposing(null)
        setEditing(null)
      },
      add: async (target, text) => {
        const exit = await live.current.add({
          sessionId: live.current.sessionId,
          path: target.path,
          kind: live.current.kind,
          quote: target.quote,
          start: target.start,
          text,
        })
        if (Exit.isFailure(exit)) return addReviewCommentFailure(Cause.squash(exit.cause))
        setComposing(null)
        return null
      },
      update: async (id, text) => {
        const exit = await live.current.update({ sessionId: live.current.sessionId, id, text })
        if (Exit.isFailure(exit)) return updateReviewCommentFailure(Cause.squash(exit.cause))
        setEditing(null)
        return null
      },
      remove: removeDraft,
      report,
      reportView,
      reportNoDiff,
    }
  }, [report, reportView, reportNoDiff])

  const draftsOf = (): ReviewDraft[] =>
    comments.map((comment) => {
      const entry = comment.kind === kind ? anchors.get(comment.path) : undefined
      const anchor = entry?.anchors.get(comment.id) ?? null
      return {
        path: comment.path,
        text: comment.text,
        quote: comment.quote,
        start: comment.start,
        rows: anchor === null ? null : entry!.rows,
        anchor,
        outdated: comment.kind === kind && isOutdated(comment),
      }
    })

  const clearAll = async () => {
    setProblem(null)
    const exit = await clear({ sessionId })
    if (Exit.isFailure(exit))
      setProblem({ failure: clearReviewCommentsFailure(), retry: () => void clearAll() })
  }
  const send = async () => {
    if (comments.length === 0 || session === undefined) return
    setProblem(null)
    await sendMessage({
      projectPath: session.projectPath,
      sessionId,
      draft: { ...emptyDraft, text: reviewMessage(draftsOf()) },
    })
    // A failed send puts its text back in the composer and says why there; the comments stay.
    if (registry.get(sendFailureOf(sessionId)) === null) await clearAll()
  }

  const focusedDiff = () => {
    for (const path of paths) {
      const view = views.current.get(path)
      if (view?.hasFocus === true) return { path, view }
    }
    return null
  }
  // A file the keyboard moved to before its diff was read, which gets the caret once it is.
  const caretTo = useRef<{ readonly kind: string; readonly path: string } | null>(null)
  const moveToFile = (step: 1 | -1) => {
    const at = focusedDiff()
    if (at === null) return
    const next = adjacentFile(
      paths.filter((path) => !noDiff.has(path)),
      at.path,
      step,
    )
    caretTo.current = next === null ? null : { kind, path: next }
    if (next !== null) draw([drawKey(kind, next)])
    placePendingCaret()
  }
  const placePendingCaret = () => {
    const target = caretTo.current
    if (target === null) return
    if (target.kind !== kind || noDiff.has(target.path)) {
      caretTo.current = null
      return
    }
    const view = views.current.get(target.path)
    const rows = anchors.get(target.path)?.rows
    if (view === undefined || rows === undefined) return
    caretTo.current = null
    placeCaretOnRow(view, firstChangedRow(rows))
  }
  useEffect(placePendingCaret, [anchors, noDiff, kind])
  useEffect(() => {
    keepDrawn.current = (path) =>
      shownByPath.has(path) ||
      composing?.path === path ||
      editingPath === path ||
      caretTo.current?.path === path
  })
  useCommandHandlers(
    {
      "allChanges.comment": () => {
        const at = focusedDiff()
        const rows = at === null ? undefined : anchors.get(at.path)?.rows
        if (at === null || rows === undefined) return
        setEditing(null)
        setComposing(composingOf(at.path, rows, selectedRows(at.view.state)))
        returnTo.current = { path: at.path, pos: at.view.state.selection.main.head }
      },
      "allChanges.nextFile": () => moveToFile(1),
      "allChanges.previousFile": () => moveToFile(-1),
    },
    focus === "diff",
  )
  useCommandHandlers({ "allChanges.sendReview": () => void send() }, focus !== "outside")

  useEffect(() => {
    const back = returnTo.current
    if (composing !== null || back === null) return
    returnTo.current = null
    const view = views.current.get(back.path)
    if (view !== undefined) placeCaret(view, back.pos)
  }, [composing])

  const opened = useRef(false)
  const first = paths[0]
  const firstRows = first === undefined ? undefined : anchors.get(first)?.rows
  useEffect(() => {
    const view = first === undefined ? undefined : views.current.get(first)
    if (opened.current || view === undefined || firstRows === undefined) return
    opened.current = true
    placeCaretOnRow(view, firstChangedRow(firstRows))
  }, [first, firstRows])

  const sendHint = useKeyHint("Send review", "allChanges.sendReview")
  const count = comments.length
  return (
    <div
      ref={root}
      className="iv-all-changes"
      data-keybinding-area="allChanges"
      onFocus={syncFocus}
      onBlur={syncFocus}
    >
      <div className="iv-all-changes__strip">
        <Chips
          label="Changes"
          options={kinds}
          value={kind}
          onChange={(value) => onKindChange(value === "committed" ? "committed" : "working")}
        />
        <div className="iv-all-changes__review">
          <span className="iv-all-changes__drafts">
            {count === 0 ? "No drafts" : `${count} ${count === 1 ? "draft" : "drafts"}`}
          </span>
          {outdatedCount > 0 && (
            <span className="iv-review-draft__badge">{outdatedCount} outdated</span>
          )}
          <span className="iv-all-changes__spacer" />
          <Button variant="ghost" size="sm" disabled={count === 0} onClick={() => void clearAll()}>
            Discard all
          </Button>
          <Tooltip content={sendHint}>
            <Button variant="primary" size="sm" disabled={count === 0} onClick={() => void send()}>
              Send review
            </Button>
          </Tooltip>
        </div>
      </div>
      {problem !== null && (
        <ErrorMessage
          message={problem.failure.text}
          {...(problem.failure.retryable && { onRetry: problem.retry })}
        />
      )}
      <div className="iv-all-changes__scroll">
        {paths.length === 0 && empty !== undefined && <EmptyMessage>{empty}</EmptyMessage>}
        {paths.map((path) =>
          isDrawn(path) ? (
            <div
              key={`${kind}\n${path}`}
              ref={watchDrawn}
              data-draw-key={drawKey(kind, path)}
              data-path={path}
            >
              <ChangedFileDiff
                sessionId={sessionId}
                workingFolder={workingFolder}
                kind={kind}
                path={path}
                comments={shownByPath.get(path) ?? NO_DRAFTS}
                composing={composing?.path === path ? composing : null}
                editing={editingPath === path ? editing : null}
                actions={actions}
                onOpenFile={openFile}
              />
            </div>
          ) : (
            <section
              key={`${kind}\n${path}`}
              ref={watchUndrawn}
              data-draw-key={drawKey(kind, path)}
              className="iv-all-changes__file iv-all-changes__file--undrawn"
              aria-label={path}
            >
              <header className="iv-all-changes__file-head">
                <span className="iv-all-changes__path" title={path}>
                  {path}
                </span>
              </header>
            </section>
          ),
        )}
        {gone.map((path) => (
          <section key={path} className="iv-all-changes__file" aria-label={path}>
            <header className="iv-all-changes__file-head">
              <span className="iv-all-changes__path" title={path}>
                {path}
              </span>
              <span className="iv-all-changes__counts">no longer changed</span>
            </header>
            {(shownByPath.get(path) ?? NO_DRAFTS).map((comment) => (
              <div key={comment.id} className="iv-all-changes__outdated">
                {editing === comment.id ? (
                  <DraftEditor
                    label={fileName(path)}
                    initial={comment.text}
                    onSave={(text) => actions.update(comment.id, text)}
                    onCancel={actions.cancel}
                  />
                ) : (
                  <DraftCard
                    comment={comment}
                    where="its file no longer has changes"
                    outdated
                    onEdit={() => actions.edit(comment.id)}
                    onRemove={() => actions.remove(comment.id)}
                  />
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

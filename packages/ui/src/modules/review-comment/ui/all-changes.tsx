import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { AllChangesProps } from "@ivin/plugin-api/ui"
import { Cause, Exit } from "effect"
import { useCallback, useMemo, useState } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { Chips } from "../../../core/components/chips/chips.tsx"
import { EmptyMessage } from "../../../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { emptyDraft } from "../../session/rules/draft.ts"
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
import {
  ChangedFileDiff,
  type Composing,
  type FileAnchors,
  type ReviewActions,
} from "./changed-file-diff.tsx"
import { DraftCard } from "./draft-card.tsx"
import { DraftEditor } from "./draft-editor.tsx"
import { fileName } from "../../file/rules/file-name.ts"
import "./all-changes.css"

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
  const sendMessage = useAtomSet(sendMessageAtom)
  const [composing, setComposing] = useState<Composing | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [anchors, setAnchors] = useState<ReadonlyMap<string, FileAnchors>>(new Map())
  const [failure, setFailure] = useState<string | null>(null)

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

  const actions: ReviewActions = {
    composing,
    editing,
    compose: (next) => {
      setEditing(null)
      setComposing(next)
    },
    edit: (id) => {
      setComposing(null)
      setEditing(id)
    },
    cancel: () => {
      setComposing(null)
      setEditing(null)
    },
    add: async (target, text) => {
      const exit = await add({
        sessionId,
        path: target.path,
        kind,
        quote: target.quote,
        start: target.start,
        text,
      })
      if (Exit.isFailure(exit)) return addReviewCommentFailure().text
      setComposing(null)
      return null
    },
    update: async (id, text) => {
      const exit = await update({ sessionId, id, text })
      if (Exit.isFailure(exit)) return updateReviewCommentFailure(Cause.squash(exit.cause)).text
      setEditing(null)
      return null
    },
    remove: (id) => {
      setFailure(null)
      void remove({ sessionId, id }).then((exit) => {
        if (Exit.isFailure(exit)) setFailure(removeReviewCommentFailure().text)
      })
    },
    report,
  }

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

  const send = () => {
    if (comments.length === 0) return
    setFailure(null)
    sendMessage({
      projectPath: session?.projectPath ?? "",
      sessionId,
      draft: { ...emptyDraft, text: reviewMessage(draftsOf()) },
    })
    void clear({ sessionId }).then((exit) => {
      if (Exit.isFailure(exit)) setFailure(clearReviewCommentsFailure().text)
    })
  }
  const discardAll = () => {
    setFailure(null)
    void clear({ sessionId }).then((exit) => {
      if (Exit.isFailure(exit)) setFailure(clearReviewCommentsFailure().text)
    })
  }

  const count = comments.length
  return (
    <div className="iv-all-changes">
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
          <Button variant="ghost" size="sm" disabled={count === 0} onClick={discardAll}>
            Discard all
          </Button>
          <Button variant="primary" size="sm" disabled={count === 0} onClick={send}>
            Send review
          </Button>
        </div>
      </div>
      {failure !== null && <ErrorMessage message={failure} />}
      <div className="iv-all-changes__scroll">
        {paths.length === 0 && empty !== undefined && <EmptyMessage>{empty}</EmptyMessage>}
        {paths.map((path) => (
          <ChangedFileDiff
            key={`${kind}\n${path}`}
            sessionId={sessionId}
            workingFolder={workingFolder}
            kind={kind}
            path={path}
            comments={shown.filter((comment) => comment.path === path)}
            actions={actions}
            onOpenFile={() => onOpenFile(path)}
          />
        ))}
        {gone.map((path) => (
          <section key={path} className="iv-all-changes__file" aria-label={path}>
            <header className="iv-all-changes__file-head">
              <span className="iv-all-changes__path" title={path}>
                {path}
              </span>
              <span className="iv-all-changes__counts">no longer changed</span>
            </header>
            {shown
              .filter((comment) => comment.path === path)
              .map((comment) => (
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

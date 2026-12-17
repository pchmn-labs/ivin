import { useAtomRefresh, useAtomValue } from "@effect/atom-react"
import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { EditorView } from "@codemirror/view"
import type { ReviewComment } from "@ivin/contracts/review-comment"
import { Button } from "../../../core/components/button/button.tsx"
import { CodeView } from "../../../core/components/code-view/code-view.tsx"
import { reviewExtensions, trackView } from "../adapters/review-extension.ts"
import type { ActionFailure, ChangeKind } from "@ivin/plugin-api/ui"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { committedBasesOf } from "../../file/atoms/committed-base.ts"
import { baseOfPath } from "../../file/rules/committed-base.ts"
import { diffOf } from "../../file/atoms/read-diff.ts"
import { diffDocument } from "../../file/rules/diff-document.ts"
import { diffReading, diffReadingFailure } from "../../file/rules/diff-reading.ts"
import { fileName } from "../../file/rules/file-name.ts"
import {
  type LineStart,
  type QuotedLine,
  type RowRange,
  anchorOf,
  quoteOf,
  startOf,
} from "../rules/review-anchor.ts"
import { lineLabel } from "../rules/review-message.ts"
import { DraftCard } from "./draft-card.tsx"
import { DraftEditor } from "./draft-editor.tsx"
import type { DiffLine } from "@ivin/contracts/file"
import "./all-changes.css"

export interface Composing {
  readonly path: string
  readonly range: RowRange
  readonly quote: readonly [QuotedLine, ...QuotedLine[]]
  readonly start: LineStart
}

export interface FileAnchors {
  readonly rows: ReadonlyArray<DiffLine>
  readonly anchors: ReadonlyMap<string, RowRange | null>
}

export interface ReviewActions {
  readonly compose: (composing: Composing) => void
  readonly edit: (id: string) => void
  readonly cancel: () => void
  readonly add: (composing: Composing, text: string) => Promise<ActionFailure | null>
  readonly update: (id: string, text: string) => Promise<ActionFailure | null>
  readonly remove: (id: string) => void
  readonly report: (path: string, anchors: FileAnchors | null) => void
  // True while the file shows a message in place of a diff, which has no view to put a caret in.
  readonly reportNoDiff: (path: string, noDiff: boolean) => void
  readonly reportView: (path: string, view: EditorView | null) => void
}

export const composingOf = (
  path: string,
  rows: ReadonlyArray<DiffLine>,
  range: RowRange,
): Composing => ({ path, range, quote: quoteOf(rows, range), start: startOf(rows[range.from]!) })

const NO_DRAFTS: ReadonlyArray<ReviewComment> = []

export const ChangedFileDiff = memo(function ChangedFileDiff({
  sessionId,
  workingFolder,
  kind,
  path,
  comments,
  composing,
  editing,
  actions,
  onOpenFile,
}: {
  sessionId: string
  workingFolder: string
  kind: ChangeKind
  path: string
  comments: ReadonlyArray<ReviewComment>
  // Only this file's: another file's composing or editing leaves this one's props as they were.
  composing: Composing | null
  editing: string | null
  actions: ReviewActions
  onOpenFile: (path: string) => void
}) {
  const diffKind = kind === "committed" ? "committed_diff" : "diff"
  const atom = diffOf(
    diffKind,
    sessionId,
    workingFolder,
    path,
    baseOfPath(useAtomValue(committedBasesOf(sessionId)), path),
  )
  const retry = useAtomRefresh(atom)
  const result = useDeferredValue(useAtomValue(atom))
  const reading = AsyncResult.isSuccess(result)
    ? diffReading(result.value, path, diffKind)
    : AsyncResult.isFailure(result)
      ? diffReadingFailure(Cause.squash(result.cause), path)
      : null
  const diff = reading?.kind === "text" ? reading.diff : null
  const document = useMemo(() => (diff === null ? null : diffDocument(diff.hunks)), [diff])
  const rows = document?.layout.rows ?? null
  const mine = comments.length > 0 ? comments : NO_DRAFTS

  const anchored = useMemo(
    () =>
      new Map(
        rows === null ? [] : mine.map((comment) => [comment.id, anchorOf(comment, rows)] as const),
      ),
    [mine, rows],
  )
  const { report, reportView, reportNoDiff } = actions
  const tracker = useMemo(() => trackView((view) => reportView(path, view)), [reportView, path])
  useEffect(() => {
    report(path, rows === null ? null : { rows, anchors: anchored })
    return () => report(path, null)
  }, [report, path, rows, anchored])
  const noDiff = reading?.kind === "message"
  useEffect(() => {
    reportNoDiff(path, noDiff)
    return () => reportNoDiff(path, false)
  }, [reportNoDiff, path, noDiff])

  const [hosts, setHosts] = useState<ReadonlyMap<string, HTMLElement>>(new Map())
  const onSlot = useCallback((key: string, element: HTMLElement | null) => {
    setHosts((current) => {
      const next = new Map(current)
      if (element === null) next.delete(key)
      else next.set(key, element)
      return next
    })
  }, [])

  const placed = mine.flatMap((comment) => {
    const range = anchored.get(comment.id)
    return range == null ? [] : [{ comment, range }]
  })
  const outdated = rows === null ? [] : mine.filter((comment) => anchored.get(comment.id) == null)

  const extensions = useMemo(
    () =>
      rows === null
        ? []
        : [
            tracker,
            EditorView.lineWrapping,
            reviewExtensions({
              commented: placed.map(({ range }) => range),
              writing: composing?.range ?? null,
              slots: [
                ...placed.map(({ comment, range }) => ({ key: comment.id, after: range.to })),
                ...(composing === null ? [] : [{ key: "new", after: composing.range.to }]),
              ],
              onSlot,
              onComment: (range) => actions.compose(composingOf(path, rows, range)),
            }),
          ],
    // `actions.compose` is stable per view; the rest is what the layer shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      rows,
      placed.map(({ comment, range }) => `${comment.id}:${range.from}:${range.to}`).join(),
      composing,
      onSlot,
      tracker,
    ],
  )

  const labelOf = (comment: ReviewComment) =>
    lineLabel({
      path,
      text: comment.text,
      quote: comment.quote,
      start: comment.start,
      rows,
      anchor: anchored.get(comment.id) ?? null,
      outdated: anchored.get(comment.id) == null,
    })

  const draftCard = (comment: ReviewComment, isOutdated: boolean) =>
    editing === comment.id ? (
      <DraftEditor
        label={`${fileName(path)} · ${labelOf(comment)}`}
        initial={comment.text}
        onSave={(text) => actions.update(comment.id, text)}
        onCancel={actions.cancel}
      />
    ) : (
      <DraftCard
        comment={comment}
        where={labelOf(comment)}
        outdated={isOutdated}
        onEdit={() => actions.edit(comment.id)}
        onRemove={() => actions.remove(comment.id)}
      />
    )

  const added = diff?.added ?? 0
  const deleted = diff?.deleted ?? 0
  return (
    <section
      className={
        reading === null
          ? "iv-all-changes__file iv-all-changes__file--undrawn"
          : "iv-all-changes__file"
      }
      aria-label={path}
    >
      <header className="iv-all-changes__file-head">
        <span className="iv-all-changes__path" title={path}>
          {path}
        </span>
        {diff !== null && (
          <span className="iv-all-changes__counts">
            <span className="iv-all-changes__added">+{added}</span>{" "}
            <span className="iv-all-changes__deleted">−{deleted}</span>
          </span>
        )}
        {diff?.status !== "deleted" && (
          <Button variant="ghost" size="sm" icon="file" onClick={() => onOpenFile(path)}>
            Open file
          </Button>
        )}
      </header>
      {outdated.map((comment) => (
        <div key={comment.id} className="iv-all-changes__outdated">
          {draftCard(comment, true)}
        </div>
      ))}
      {document !== null ? (
        <>
          <CodeView
            text={document.text}
            diff={document.layout}
            fileName={fileName(path)}
            extensions={extensions}
            autoHeight
          />
          {placed.map(({ comment }) => {
            const host = hosts.get(comment.id)
            return host === undefined
              ? null
              : createPortal(draftCard(comment, false), host, comment.id)
          })}
          {composing !== null &&
            hosts.get("new") !== undefined &&
            createPortal(
              <DraftEditor
                label={`${fileName(path)} · ${lineLabel({
                  path,
                  text: "",
                  quote: composing.quote,
                  start: composing.start,
                  rows,
                  anchor: composing.range,
                  outdated: false,
                })}`}
                initial=""
                onSave={(text) => actions.add(composing, text)}
                onCancel={actions.cancel}
              />,
              hosts.get("new")!,
            )}
        </>
      ) : reading !== null && reading.kind === "message" ? (
        <div className="iv-all-changes__message">
          {AsyncResult.isFailure(result) ? (
            <ErrorMessage message={reading.text} {...(reading.retryable && { onRetry: retry })} />
          ) : (
            <Text tone="muted">{reading.text}</Text>
          )}
        </div>
      ) : null}
    </section>
  )
})

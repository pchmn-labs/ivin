import { useAtomRefresh, useAtomValue } from "@effect/atom-react"
import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useDeferredValue, useMemo } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { CodeBlock } from "../../../core/components/code-block/code-block.tsx"
import { CodeView } from "../../../core/components/code-view/code-view.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { committedBasesOf } from "../atoms/committed-base.ts"
import { baseOfPath } from "../rules/committed-base.ts"
import { diffOf } from "../atoms/read-diff.ts"
import { type DiffKind, diffReading, diffReadingFailure } from "../rules/diff-reading.ts"
import { diffDocument } from "../rules/diff-document.ts"
import { fileName } from "../rules/file-name.ts"
import "./diff-view.css"

export function DiffView({
  kind,
  sessionId,
  workingFolder,
  path,
  onOpenFile,
  onOpenCommitted,
}: {
  kind: DiffKind
  sessionId: string
  workingFolder: string
  path: string
  onOpenFile: () => void
  onOpenCommitted?: (() => void) | undefined
}) {
  const atom = diffOf(
    kind,
    sessionId,
    workingFolder,
    path,
    baseOfPath(useAtomValue(committedBasesOf(sessionId)), path),
  )
  const retry = useAtomRefresh(atom)
  // A long diff renders in a transition, so the window keeps answering while it opens.
  const result = useDeferredValue(useAtomValue(atom))
  const reading = AsyncResult.isSuccess(result)
    ? diffReading(result.value, path, kind)
    : AsyncResult.isFailure(result)
      ? diffReadingFailure(Cause.squash(result.cause), path)
      : null
  const diff = reading?.kind === "text" ? reading.diff : null
  const document = useMemo(() => (diff === null ? null : diffDocument(diff.hunks)), [diff])
  const deletedFile = diff?.status === "deleted"
  const unchanged = AsyncResult.isSuccess(result) && result.value.kind === "unchanged"
  const offerCommitted = kind === "diff" && unchanged && onOpenCommitted !== undefined

  return (
    <div className="iv-diff-view">
      <div className="iv-diff-view__head">
        <span className="iv-diff-view__path" title={path}>
          {path}
        </span>
        {diff !== null && (
          <span className="iv-diff-view__counts">
            <span className="iv-diff-view__added">+{diff.added}</span>{" "}
            <span className="iv-diff-view__deleted">−{diff.deleted}</span>
          </span>
        )}
        {!deletedFile && (
          <Button variant="ghost" size="sm" icon="file" onClick={onOpenFile}>
            Open file
          </Button>
        )}
      </div>
      {document !== null ? (
        <CodeView
          text={document.text}
          diff={document.layout}
          fileName={fileName(path)}
          data-testid="diff-view"
        />
      ) : reading !== null && reading.kind === "message" ? (
        <div className="iv-diff-view__message">
          {AsyncResult.isFailure(result) ? (
            <ErrorMessage message={reading.text} {...(reading.retryable && { onRetry: retry })} />
          ) : (
            <Text tone="muted">{reading.text}</Text>
          )}
          {reading.gitMessage !== null && <CodeBlock text={reading.gitMessage} />}
          {offerCommitted && (
            <CommittedOffer
              sessionId={sessionId}
              workingFolder={workingFolder}
              path={path}
              onOpen={onOpenCommitted}
            />
          )}
        </div>
      ) : null}
    </div>
  )
}

function CommittedOffer({
  sessionId,
  workingFolder,
  path,
  onOpen,
}: {
  sessionId: string
  workingFolder: string
  path: string
  onOpen: () => void
}) {
  const base = baseOfPath(useAtomValue(committedBasesOf(sessionId)), path)
  const result = useAtomValue(diffOf("committed_diff", sessionId, workingFolder, path, base))
  if (!AsyncResult.isSuccess(result) || result.value.kind !== "text") return null
  return (
    <Button variant="secondary" size="sm" onClick={onOpen}>
      Show what the branch's commits changed
    </Button>
  )
}

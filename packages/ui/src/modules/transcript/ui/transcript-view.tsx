import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useMemo, useRef, useState } from "react"
import { Virtuoso } from "react-virtuoso"
import { transcriptOf } from "../atoms/get-items.ts"
import { loadItemsBeforeAtom } from "../atoms/load-items-before.ts"
import {
  FailureHeader,
  FailureSkeleton,
} from "../../../core/components/failure-state/failure-state.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { liveWorkRow, shownRows, type TranscriptRow as RowData } from "../rules/turns.ts"
import { useLoadBefore } from "../hooks/use-load-before.ts"
import { useRestoredPlace, useSavePlace } from "../hooks/use-transcript-place.ts"
import { useFollowTranscript } from "../hooks/use-follow-transcript.ts"
import { useShownRangeStore } from "../hooks/use-shown-range.ts"
import { useScrollToJumpTarget } from "../hooks/use-scroll-to-jump-target.ts"
import { TranscriptRow } from "./transcript-row.tsx"
import { TranscriptMarks } from "./transcript-marks.tsx"
import { SelectionActions } from "./selection-actions.tsx"
import { BackgroundFold } from "./background-fold.tsx"
import { TurnEnd } from "./turn-end.tsx"
import { TurnWork } from "./turn-work.tsx"
import type { BackgroundTask } from "@ivin/contracts/session"
import "./transcript-view.css"

// Virtuoso counts down from here when rows are prepended, so it keeps the scroll anchor.
const FIRST_ITEM_INDEX = 1_000_000
// One 24px transcript line and the item's 8px padding above and below; keep in step with transcript-view.css.
const ROW_HEIGHT = 40
// The worktree made for the session's first message; "none" once no worktree is being made.
export type FirstWorktree = "pending" | "none"

// `live`: the session's agent is working, so its last turn is under way.
export function TranscriptView({
  sessionId,
  live = false,
  sessionGone = false,
  background = [],
  firstWorktree,
}: {
  sessionId: string
  live?: boolean
  sessionGone?: boolean
  // The tasks the agent rests on; the fold under the last turn lists them.
  background?: ReadonlyArray<BackgroundTask>
  firstWorktree?: FirstWorktree | undefined
}) {
  const { loaded, failed, hasBefore, prepended, rows, oldestId } = useAtomValue(
    transcriptOf(sessionId).view,
  )
  const messageActions = useAtomValue(settingsAtom).transcript.messageActions
  const retry = useAtomRefresh(transcriptOf(sessionId).list.status)
  const loadItemsBefore = useAtomSet(loadItemsBeforeAtom)
  const allShown = useMemo(() => shownRows(rows, live), [rows, live])
  const first = allShown[0]
  const firstItem = useAtomValue(
    transcriptOf(sessionId).list.item(first?.type === "item" ? first.id : ""),
  )
  // The folder line lives in the header, where its placeholder was, so it replaces it without a row being prepended.
  const folderLineId =
    !hasBefore &&
    first?.type === "item" &&
    firstItem?.type === "working_folder" &&
    allShown.length > 1
      ? first.id
      : undefined
  const lifted = folderLineId !== undefined
  const shown = lifted ? allShown.slice(1) : allShown
  const folderLineCame = firstItem?.type === "working_folder"
  // The session's status leaves preparing_worktree before the folder line reaches the transcript.
  const [folderLineAwaited, setFolderLineAwaited] = useState(false)
  if (firstWorktree === "pending" && allShown.length === 1 && !folderLineCame && !folderLineAwaited)
    setFolderLineAwaited(true)
  if (folderLineAwaited && (folderLineCame || firstWorktree === "none")) setFolderLineAwaited(false)
  const folderLineDue = (firstWorktree === "pending" || folderLineAwaited) && !folderLineCame
  const liveId = live ? liveWorkRow(shown)?.id : undefined
  const firstIndex = FIRST_ITEM_INDEX - prepended + (lifted ? 1 : 0)
  const restored = useRestoredPlace({ sessionId, loaded, firstIndex })
  const following = useRef(restored === undefined)
  const save = useSavePlace({ sessionId, firstIndex, following })
  const { scrollerRef, totalListHeightChanged } = useFollowTranscript({
    rows,
    live,
    following,
    list: save.list,
  })
  const shownRange = useShownRangeStore()
  const container = useRef<HTMLDivElement>(null)
  const rowIds = useMemo(() => shown.map((row) => row.id), [shown])
  const targetIndex = useScrollToJumpTarget({
    sessionId,
    rows: shown,
    headerItemId: folderLineId,
    list: save.list,
    following,
  })
  const loadBefore = useLoadBefore({
    oldestId,
    firstIndex,
    hasBefore,
    load: () => loadItemsBefore(sessionId),
  })

  if (failed && !loaded) return <TranscriptFailure sessionGone={sessionGone} retry={retry} />
  if (!loaded) return <TranscriptEmpty>Loading the transcript…</TranscriptEmpty>
  if (shown.length === 0)
    return <TranscriptEmpty>No messages yet. Write to the agent below.</TranscriptEmpty>

  return (
    <div ref={container} className="iv-transcript" data-message-actions={messageActions}>
      <Virtuoso
        ref={save.listRef}
        scrollerRef={scrollerRef}
        data-testid="transcript"
        className="iv-transcript__list"
        data={shown}
        defaultItemHeight={ROW_HEIGHT}
        firstItemIndex={firstIndex}
        {...(targetIndex !== undefined
          ? { initialTopMostItemIndex: { index: targetIndex, align: "start" } as const }
          : restored
            ? { restoreStateFrom: restored.list }
            : { initialTopMostItemIndex: { index: "LAST", align: "end" } as const })}
        computeItemKey={(_, row) => row.id}
        totalListHeightChanged={totalListHeightChanged}
        components={{ Header: TranscriptHeader, Footer: TranscriptFooter }}
        context={{ sessionId, background, folderLineDue, folderLineId }}
        rangeChanged={(range) => {
          loadBefore.rangeChanged(range)
          shownRange.setTop(range.startIndex)
        }}
        atBottomStateChange={shownRange.setAtBottom}
        startReached={loadBefore.startReached}
        itemContent={(_, row) => (
          <RowContent sessionId={sessionId} row={row} live={row.id === liveId} />
        )}
      />
      <TranscriptMarks
        sessionId={sessionId}
        rowIds={rowIds}
        range={shownRange}
        firstIndex={firstIndex}
      />
      <SelectionActions sessionId={sessionId} container={container} />
    </div>
  )
}

function RowContent({ sessionId, row, live }: { sessionId: string; row: RowData; live: boolean }) {
  if (row.type === "item") return <TranscriptRow sessionId={sessionId} id={row.id} />
  return (
    <>
      {(live || row.itemIds.length > 0) && (
        <div className="iv-transcript__column">
          <div
            className="iv-transcript__item iv-transcript__item--turn"
            data-answer-below={live || row.answerIds.length > 0 || undefined}
            data-live={live || undefined}
            data-testid="transcript-work"
          >
            <TurnWork sessionId={sessionId} rowId={row.id} live={live} />
          </div>
        </div>
      )}
      {row.answerIds.map((id) => (
        <TranscriptRow
          key={id}
          sessionId={sessionId}
          id={id}
          answer={!live && id === row.answerIds.at(-1)}
        />
      ))}
      {!live && row.itemIds.length > 0 && <TurnEnd sessionId={sessionId} rowId={row.id} />}
    </>
  )
}

type ListContext = {
  sessionId: string
  background: ReadonlyArray<BackgroundTask>
  folderLineDue: boolean
  folderLineId: string | undefined
}

function TranscriptHeader({ context }: { context?: ListContext }) {
  return (
    <div className="iv-transcript__header">
      {context?.folderLineDue && (
        <div className="iv-transcript__column" data-testid="preparing-worktree">
          <div className="iv-transcript__item">
            <div className="iv-transcript__folder-due">
              <Icon name="loader" size={14} />
              <Text size="sm" tone="muted">
                Creating a worktree…
              </Text>
            </div>
          </div>
        </div>
      )}
      {context?.folderLineId !== undefined && (
        <TranscriptRow sessionId={context.sessionId} id={context.folderLineId} />
      )}
    </div>
  )
}

function TranscriptFooter({ context }: { context?: ListContext }) {
  return (
    <>
      {context && <BackgroundFold sessionId={context.sessionId} tasks={context.background} />}
      <div className="iv-transcript__footer" />
    </>
  )
}

function TranscriptEmpty({ children }: { children: string }) {
  return (
    <div className="iv-transcript iv-transcript__empty">
      <Text tone="muted">{children}</Text>
    </div>
  )
}

function TranscriptFailure({ sessionGone, retry }: { sessionGone: boolean; retry: () => void }) {
  return (
    <div className="iv-transcript iv-transcript__failure">
      <FailureHeader
        message={
          sessionGone ? "This session no longer exists." : "The transcript could not be loaded."
        }
        {...(!sessionGone && { onRetry: retry })}
      />
      <FailureSkeleton />
    </div>
  )
}

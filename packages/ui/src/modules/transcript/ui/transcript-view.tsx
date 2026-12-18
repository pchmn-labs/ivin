import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useCallback, useMemo, useRef, useState } from "react"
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
import { useReadingPlace, useRestoredPlace } from "../hooks/use-transcript-place.ts"
import { useFollowTranscript } from "../hooks/use-follow-transcript.ts"
import { useShownRangeStore, useWatchShownRange } from "../hooks/use-shown-range.ts"
import { useDrawAhead } from "../hooks/use-draw-ahead.ts"
import { useScrollToJumpTarget } from "../hooks/use-scroll-to-jump-target.ts"
import { TranscriptRow } from "./transcript-row.tsx"
import { BlankSessionActions, SessionActions } from "./session-actions.tsx"
import { TranscriptMarks } from "./transcript-marks.tsx"
import { TranscriptSide } from "./transcript-side.tsx"
import { SelectionActions } from "./selection-actions.tsx"
import { BackgroundFold } from "./background-fold.tsx"
import { TurnEnd } from "./turn-end.tsx"
import { TurnWork } from "./turn-work.tsx"
import type { BackgroundTask } from "@ivin/contracts/session"
import "./transcript-view.css"

// Row indexes count down from here when rows are prepended, so a row keeps its index.
const FIRST_ITEM_INDEX = 1_000_000
// The worktree made for the session's first message; "none" once no worktree is being made.
export type FirstWorktree = "pending" | "none"

// `live`: the session's agent is working, so its last turn is under way.
export function TranscriptView({
  sessionId,
  live = false,
  sessionGone = false,
  background = [],
  firstWorktree,
  sideActions = false,
}: {
  sessionId: string
  live?: boolean
  sessionGone?: boolean
  // The tasks the agent rests on; the fold under the last turn lists them.
  background?: ReadonlyArray<BackgroundTask>
  firstWorktree?: FirstWorktree | undefined
  // The session's actions in the side lane, while the session header is not shown.
  sideActions?: boolean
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
  // Without the folder line: trimming the transcript off screen brings it back as a row.
  const placeIndex = FIRST_ITEM_INDEX - prepended
  const firstIndex = placeIndex + (lifted ? 1 : 0)
  const restored = useRestoredPlace({ sessionId, loaded, firstIndex: placeIndex })
  const following = useRef(restored === undefined)
  const readingRef = useReadingPlace({
    sessionId,
    firstIndex: placeIndex,
    rows: shown,
    following,
    restored,
  })
  const { scrollerRef, scroller, pin } = useFollowTranscript({ rows, live, following })
  const shownRange = useShownRangeStore()
  const watchShownRange = useWatchShownRange(shownRange)
  const drawAhead = useDrawAhead()
  const listRef = useCallback(
    (element: HTMLDivElement | null) => {
      scrollerRef(element)
      readingRef(element)
      watchShownRange(element)
      drawAhead(element)
    },
    [scrollerRef, readingRef, watchShownRange, drawAhead],
  )
  const container = useRef<HTMLDivElement>(null)
  const rowIds = useMemo(() => shown.map((row) => row.id), [shown])
  useScrollToJumpTarget({
    sessionId,
    rows: shown,
    headerItemId: folderLineId,
    scroller,
    following,
    pin,
  })
  const topRef = useLoadBefore({
    oldestId,
    hasBefore,
    load: () => loadItemsBefore(sessionId),
  })

  if (!loaded || shown.length === 0) {
    return (
      <>
        {failed && !loaded ? (
          <TranscriptFailure sessionGone={sessionGone} retry={retry} />
        ) : (
          <TranscriptEmpty>
            {loaded ? "No messages yet. Write to the agent below." : "Loading the transcript…"}
          </TranscriptEmpty>
        )}
        {sideActions && <BlankSessionActions sessionId={sessionId} />}
      </>
    )
  }

  return (
    <div ref={container} className="iv-transcript" data-message-actions={messageActions}>
      <div ref={listRef} data-testid="transcript" className="iv-transcript__list" tabIndex={0}>
        <div className="iv-transcript__content">
          <TranscriptHeader
            sessionId={sessionId}
            folderLineDue={folderLineDue}
            folderLineId={folderLineId}
          />
          <div ref={topRef} />
          <div className="iv-transcript__rows">
            {shown.map((row, index) => (
              <div
                key={row.id}
                className="iv-transcript__row"
                data-index={firstIndex + index}
                data-list-row={row.id}
              >
                <RowContent sessionId={sessionId} row={row} live={row.id === liveId} />
              </div>
            ))}
          </div>
          <BackgroundFold sessionId={sessionId} tasks={background} />
          <div className="iv-transcript__footer" />
        </div>
      </div>
      <TranscriptSide>
        {sideActions && <SessionActions sessionId={sessionId} placement="side" />}
        <TranscriptMarks
          sessionId={sessionId}
          rowIds={rowIds}
          range={shownRange}
          firstIndex={firstIndex}
        />
      </TranscriptSide>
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
          answer={!live && id === row.lastAnswerMessageId}
        />
      ))}
      {!live && row.itemIds.length > 0 && (
        <TurnEnd sessionId={sessionId} rowId={row.id} turnId={row.turnIds[0] ?? row.id} />
      )}
    </>
  )
}

function TranscriptHeader({
  sessionId,
  folderLineDue,
  folderLineId,
}: {
  sessionId: string
  folderLineDue: boolean
  folderLineId: string | undefined
}) {
  return (
    <div className="iv-transcript__header">
      {folderLineDue && (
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
      {folderLineId !== undefined && <TranscriptRow sessionId={sessionId} id={folderLineId} />}
    </div>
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

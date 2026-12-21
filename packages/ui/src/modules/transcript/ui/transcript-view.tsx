import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { TranscriptRowDecision } from "@ivin/plugin-api/ui"
import { useCallback, useMemo, useRef, useState } from "react"
import { transcriptOf } from "../atoms/get-items.ts"
import { loadItemsBeforeAtom } from "../atoms/load-items-before.ts"
import {
  FailureHeader,
  FailureSkeleton,
} from "../../../core/components/failure-state/failure-state.tsx"
import { Icon } from "@ivin/kit"
import { Text } from "../../../core/components/text/text.tsx"
import { Slot } from "../../../app/slot-renderer.tsx"
import { transcriptFilterListAtom } from "../../plugin/atoms/contributions.ts"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { liveWorkRow, shownRows, type TranscriptRow as RowData } from "../rules/turns.ts"
import { useLoadBefore } from "../hooks/use-load-before.ts"
import { useReadingPlace, useRestoredPlace } from "../hooks/use-transcript-place.ts"
import { useFollowTranscript } from "../hooks/use-follow-transcript.ts"
import { useShownRangeStore, useWatchShownRange } from "../hooks/use-shown-range.ts"
import { useDrawAhead } from "../hooks/use-draw-ahead.ts"
import { useScrollToJumpTarget } from "../hooks/use-scroll-to-jump-target.ts"
import { TranscriptRow } from "./transcript-row.tsx"
import { BlankSessionActions } from "./session-actions.tsx"
import { TranscriptLaneContext } from "./transcript-lane-context.ts"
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
  const decisions = useAtomValue(transcriptOf(sessionId).decisions)
  const filters = useAtomValue(transcriptFilterListAtom)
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
  const folderLineDecision = folderLineId !== undefined ? decisions.get(folderLineId) : undefined
  const shown = useMemo(() => (lifted ? allShown.slice(1) : allShown), [allShown, lifted])
  const folderLineCame = firstItem?.type === "working_folder"
  // The session's status leaves preparing_worktree before the folder line reaches the transcript.
  const [folderLineAwaited, setFolderLineAwaited] = useState(false)
  if (firstWorktree === "pending" && allShown.length === 1 && !folderLineCame && !folderLineAwaited)
    setFolderLineAwaited(true)
  if (folderLineAwaited && (folderLineCame || firstWorktree === "none")) setFolderLineAwaited(false)
  const folderLineDue = (firstWorktree === "pending" || folderLineAwaited) && !folderLineCame
  const liveId = live ? liveWorkRow(shown)?.id : undefined
  const visible = useMemo(() => {
    if (decisions.size === 0) return shown
    return shown.filter((row) => {
      if (row.type === "item") return decisions.get(row.id) !== "hide"
      if (row.id === liveId) return true
      return (
        row.itemIds.some((id) => decisions.get(id) !== "hide") ||
        row.answerIds.some((id) => decisions.get(id) !== "hide")
      )
    })
  }, [shown, decisions, liveId])
  // Without the folder line: trimming the transcript off screen brings it back as a row.
  const placeIndex = FIRST_ITEM_INDEX - prepended
  const firstIndex = placeIndex + (lifted ? 1 : 0)
  const restored = useRestoredPlace({ sessionId, loaded, firstIndex: placeIndex })
  const following = useRef(restored === undefined)
  const readingRef = useReadingPlace({
    sessionId,
    firstIndex: placeIndex,
    rows: visible,
    filters,
    following,
    restored,
  })
  const { scrollerRef, scroller, pin } = useFollowTranscript({
    rows,
    live,
    filters,
    following,
  })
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
  const rowIds = useMemo(() => visible.map((row) => row.id), [visible])
  const lane = useMemo(
    () => ({ sideActions, marks: { rowIds, range: shownRange, firstIndex } }),
    [sideActions, rowIds, shownRange, firstIndex],
  )
  useScrollToJumpTarget({
    sessionId,
    rows: visible,
    rowsBeforeFilters: allShown,
    headerItemId: folderLineDecision === "hide" ? undefined : folderLineId,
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
    <TranscriptLaneContext.Provider value={lane}>
      <div ref={container} className="iv-transcript" data-message-actions={messageActions}>
        <div className="iv-transcript__top">
          <Slot slot="transcript.top" props={{ sessionId }} />
        </div>
        <div className="iv-transcript__body">
          <div ref={listRef} data-testid="transcript" className="iv-transcript__list" tabIndex={0}>
            <div className="iv-transcript__content">
              <TranscriptHeader
                sessionId={sessionId}
                folderLineDue={folderLineDue}
                folderLineId={folderLineId}
                folderLineDecision={folderLineDecision}
              />
              <div ref={topRef} />
              {!hasBefore && (
                <div className="iv-transcript__column iv-transcript__slot">
                  <Slot slot="transcript.start" props={{ sessionId }} />
                </div>
              )}
              <div className="iv-transcript__rows">
                {visible.map((row, index) => (
                  <div
                    key={row.id}
                    className="iv-transcript__row"
                    data-index={firstIndex + index}
                    data-list-row={row.id}
                  >
                    <RowContent
                      sessionId={sessionId}
                      row={row}
                      live={row.id === liveId}
                      decisions={decisions}
                    />
                  </div>
                ))}
              </div>
              <BackgroundFold sessionId={sessionId} tasks={background} />
              <div className="iv-transcript__column iv-transcript__slot">
                <Slot slot="transcript.end" props={{ sessionId }} />
              </div>
              <div className="iv-transcript__footer" />
            </div>
          </div>
          <TranscriptSide side="left">
            <Slot slot="transcript.left" props={{ sessionId }} />
          </TranscriptSide>
          <TranscriptSide side="right">
            <Slot slot="transcript.right" props={{ sessionId }} />
          </TranscriptSide>
        </div>
        <div className="iv-transcript__bottom">
          <Slot slot="transcript.bottom" props={{ sessionId }} />
        </div>
        <SelectionActions sessionId={sessionId} container={container} />
      </div>
    </TranscriptLaneContext.Provider>
  )
}

function RowContent({
  sessionId,
  row,
  live,
  decisions,
}: {
  sessionId: string
  row: RowData
  live: boolean
  decisions: ReadonlyMap<string, TranscriptRowDecision>
}) {
  if (row.type === "item") {
    return (
      <TranscriptRow sessionId={sessionId} id={row.id} folded={decisions.get(row.id) === "fold"} />
    )
  }
  const hasWork =
    live ||
    (decisions.size === 0
      ? row.itemIds.length > 0
      : row.itemIds.some((id) => decisions.get(id) !== "hide"))
  const answerIds =
    decisions.size === 0
      ? row.answerIds
      : row.answerIds.filter((id) => decisions.get(id) !== "hide")
  return (
    <>
      {hasWork && (
        <div className="iv-transcript__column">
          <div
            className="iv-transcript__item iv-transcript__item--turn"
            data-answer-below={live || answerIds.length > 0 || undefined}
            data-live={live || undefined}
            data-testid="transcript-work"
          >
            <TurnWork sessionId={sessionId} rowId={row.id} live={live} />
          </div>
        </div>
      )}
      {answerIds.map((id) => (
        <TranscriptRow
          key={id}
          sessionId={sessionId}
          id={id}
          answer={!live && id === row.lastAnswerMessageId}
          folded={decisions.get(id) === "fold"}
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
  folderLineDecision,
}: {
  sessionId: string
  folderLineDue: boolean
  folderLineId: string | undefined
  folderLineDecision: TranscriptRowDecision | undefined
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
      {folderLineId !== undefined && folderLineDecision !== "hide" && (
        <TranscriptRow
          sessionId={sessionId}
          id={folderLineId}
          folded={folderLineDecision === "fold"}
        />
      )}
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

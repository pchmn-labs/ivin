import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import { useRef } from "react"
import { Button, IconButton } from "../../../core/components/button/button.tsx"
import { Dialog } from "../../../core/components/dialog/dialog.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import type { MarkName } from "../../../core/components/harness-mark/harness-mark.tsx"
import { ResizeHandle } from "../../../core/components/resize-handle/resize-handle.tsx"
import { Tooltip } from "../../../core/components/tooltip/tooltip.tsx"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { fileName } from "../../file/rules/file-name.ts"
import { useKeyHint } from "../../keybinding/hooks/use-key-hint.ts"
import { firstMatch, focusWhenShown } from "../../../shared/adapters/focus-when-shown.ts"
import { subViewsOf } from "../atoms/list-sub-views.ts"
import { openSubViewAtom } from "../atoms/open-sub-view.ts"
import { useSubViewActions } from "../hooks/use-sub-view-actions.ts"
import { adjacentRowTab, editedFileOf, pathOf, subViewKey } from "../rules/sub-views.ts"
import { SubViewTabs } from "./sub-view-tabs.tsx"
import { ViewLauncherMenu } from "../../view/ui/view-launcher-menu.tsx"
import { ViewBody } from "../../view/ui/view-body.tsx"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import "./sub-view-card.css"

const CARD_MIN = 280

// In this order: a code editor, a tree, then what the view offers first.
const BODY_TARGETS = [
  '[contenteditable="true"]',
  '[role="tree"]',
  'input, textarea, button, [tabindex="0"]',
]

const cardMax = (card: HTMLElement) => {
  const split = card.parentElement
  const chat = split?.querySelector(".iv-tab-view__session")
  if (split == null || chat == null) return CARD_MIN
  const chatMin = parseFloat(getComputedStyle(chat).minWidth)
  const margin = parseFloat(getComputedStyle(card).marginRight)
  return split.clientWidth - chatMin - margin
}

function SubViewBody({
  sessionId,
  selected,
  close,
}: {
  sessionId: string
  selected: SubView
  close: () => void
}) {
  const { label } = useViewLook(sessionId, selected)
  return (
    <div className="iv-sub-view-card__body" role="tabpanel" aria-label={label}>
      <ViewBody sessionId={sessionId} view={selected} placement="subView" close={close} />
    </div>
  )
}

export function SubViewCard({
  sessionId,
  workingFolder,
  harnessMark,
}: {
  sessionId: string
  workingFolder: string
  harnessMark: MarkName
}) {
  const state = useAtomValue(subViewsOf(sessionId, workingFolder).value)
  const { subViews, selected, fullWidth } = state
  const onSession = fullWidth && state.sessionTabSelected
  const open = useAtomSet(openSubViewAtom)
  const card = useRef<HTMLElement>(null)
  const {
    failure,
    closing,
    confirming,
    setConfirming,
    isUnsaved,
    closeFile,
    closeMany,
    closeNow,
    saveAndClose,
    switchMode,
    showSession,
  } = useSubViewActions(sessionId, workingFolder, card)
  const fullWidthHint = useKeyHint("Full width", "tab.toggleFullWidth")
  const besideHint = useKeyHint("Beside chat", "tab.toggleFullWidth")

  const selectAdjacent = (step: 1 | -1) => {
    const next = adjacentRowTab(state, step)
    if (next === "session") void showSession()
    else if (next !== null) open({ sessionId, workingFolder, subView: next })
  }

  const hasFiles = selected !== null
  useCommandHandler(
    "tab.closeFile",
    () => selected && void closeFile(selected),
    hasFiles && !onSession,
  )
  useCommandHandler("tab.toggleFullWidth", () => void switchMode(!fullWidth), hasFiles)
  useCommandHandler("tab.nextCardTab", () => selectAdjacent(1), hasFiles)
  useCommandHandler("tab.previousCardTab", () => selectAdjacent(-1), hasFiles)
  useCommandHandler(
    "tab.focusCard",
    () => {
      if (onSession && selected !== null) open({ sessionId, workingFolder, subView: selected })
      focusWhenShown(
        () => firstMatch(card.current?.querySelector(".iv-sub-view-card__body"), BODY_TARGETS),
        {
          meanwhile: () =>
            card.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? null,
        },
      )
    },
    hasFiles,
  )

  if (selected === null) return null

  return (
    <section
      ref={card}
      className="iv-sub-view-card"
      aria-label="Open files"
      data-view-frame="subView"
      data-on-session={onSession || undefined}
    >
      {!fullWidth && (
        <ResizeHandle
          label="Resize the files card"
          edge="left"
          property="--iv-sub-view-card-width"
          name="sub-view-card"
          min={CARD_MIN}
          max={cardMax}
        />
      )}
      <div className="iv-sub-view-card__row">
        <SubViewTabs
          sessionId={sessionId}
          workingFolder={workingFolder}
          subViews={subViews}
          selected={selected}
          fullWidth={fullWidth}
          onSession={onSession}
          harnessMark={harnessMark}
          isUnsaved={isUnsaved}
          closeFile={closeFile}
          closeMany={closeMany}
          showSession={showSession}
        />
        <ViewLauncherMenu />
        {fullWidth ? (
          <Tooltip content={besideHint}>
            <Button variant="ghost" size="sm" icon="split" onClick={() => void switchMode(false)}>
              Beside chat
            </Button>
          </Tooltip>
        ) : (
          <IconButton
            icon="arrows-out"
            label="Full width"
            tooltip={fullWidthHint}
            size="sm"
            onClick={() => void switchMode(true)}
          />
        )}
      </div>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Close ${fileName((closing && (editedFileOf(closing) ?? pathOf(closing))) ?? "")} without saving?`}
        description="Your edits to it are lost unless you save them."
        actions={
          closing && (
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirming(false)
                  void closeNow(closing)
                }}
              >
                Close without saving
              </Button>
              <Button variant="primary" onClick={() => void saveAndClose(closing)}>
                Save
              </Button>
            </>
          )
        }
      />
      {failure !== null && (
        <div className="iv-sub-view-card__failure">
          <ErrorMessage message={failure.message} onRetry={failure.retry} />
        </div>
      )}
      {!onSession && (
        <SubViewBody
          key={subViewKey(selected)}
          sessionId={sessionId}
          selected={selected}
          close={() => void closeFile(selected)}
        />
      )}
    </section>
  )
}

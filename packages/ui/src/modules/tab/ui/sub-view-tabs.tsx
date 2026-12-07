import { useAtomSet } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { HarnessMark, type MarkName } from "../../../core/components/harness-mark/harness-mark.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { ContextMenu } from "../../../core/components/menu/menu.tsx"
import { TextField } from "../../../core/components/text-field/text-field.tsx"
import {
  openWithDefaultApp,
  desktopPlatform,
  showInFolder,
} from "../../file/adapters/show-in-folder.ts"
import { absoluteFilePath, fileOpeningItems } from "../../file/rules/show-in-folder.ts"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { tabMenu, useMoveTo } from "../../view/hooks/use-move-to.ts"
import { ViewTabName } from "../../view/ui/view-tab-name.tsx"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import { openSubViewAtom } from "../atoms/open-sub-view.ts"
import { closeScopeOf, type CloseScope } from "../rules/close-scope.ts"
import { editedFileOf, folderOf, pathOf, sameSubView, subViewKey } from "../rules/sub-views.ts"

const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.altKey || event.metaKey || event.ctrlKey) return
  const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const current = tabs.indexOf(document.activeElement as HTMLButtonElement)
  const target = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: tabs.length - 1 }[
    event.key
  ]
  const next = target === undefined ? undefined : tabs[target]
  if (current < 0 || next === undefined || target === current) return
  event.preventDefault()
  next.focus()
  next.click()
}

const stopMiddleClickScroll = (event: { button: number; preventDefault: () => void }) => {
  if (event.button === 1) event.preventDefault()
}

function SubViewTab({
  sessionId,
  workingFolder,
  subView,
  selected,
  unsaved,
  onOpen,
  onClose,
  onCloseMany,
}: {
  sessionId: string
  workingFolder: string
  subView: SubView
  selected: boolean
  unsaved: boolean
  onOpen: () => void
  onClose: () => Promise<void>
  onCloseMany: (scope: CloseScope) => void
}) {
  const unsavedId = `${useId()}-unsaved`
  const item = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) item.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [selected])
  const { title, detail, label, icon, rename } = useViewLook(sessionId, subView)
  const moveTo = useMoveTo(sessionId, workingFolder, subView, "subView")
  const [draft, setDraft] = useState<string | null>(null)
  const startRename = rename && (() => setDraft(title))
  const saveRename = () => {
    if (draft === null) return
    const name = draft.trim()
    setDraft(null)
    rename?.(name === "" ? null : name)
  }
  const file = editedFileOf(subView)
  const runOnFile = (action: (path: string) => Promise<string | null>) => {
    if (file === null) return
    void action(absoluteFilePath(folderOf(subView) ?? workingFolder, file)).then((problem) => {
      if (problem !== null) notify({ message: problem })
    })
  }
  const fileItems =
    file === null
      ? []
      : fileOpeningItems(
          desktopPlatform(),
          file,
          () => runOnFile(openWithDefaultApp),
          () => runOnFile(showInFolder),
        )
  return (
    <ContextMenu items={tabMenu(moveTo, () => void onClose(), startRename, onCloseMany, fileItems)}>
      <div
        ref={item}
        className="iv-sub-view-card__item"
        role="presentation"
        data-selected={selected || undefined}
        data-unsaved={unsaved || undefined}
        onMouseDown={stopMiddleClickScroll}
        onAuxClick={(event) => {
          if (event.button !== 1) return
          event.preventDefault()
          void onClose()
        }}
      >
        {draft !== null ? (
          <span className="iv-sub-view-card__tab" role="presentation">
            <span className="iv-sub-view-card__icon" aria-hidden>
              {icon}
            </span>
            <TextField
              size="sm"
              className="iv-sub-view-card__rename"
              label={`Name of ${title}`}
              value={draft}
              autoFocus
              spellCheck={false}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={saveRename}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur()
                if (event.key === "Escape") setDraft(null)
              }}
            />
          </span>
        ) : (
          <button
            type="button"
            role="tab"
            className="iv-sub-view-card__tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            title={pathOf(subView) ?? title}
            aria-describedby={unsaved ? unsavedId : undefined}
            data-view-tab={subViewKey(subView)}
            data-movable={moveTo.length > 0 || undefined}
            onClick={onOpen}
            onDoubleClick={startRename}
          >
            <span className="iv-sub-view-card__icon" aria-hidden>
              {icon}
            </span>
            <ViewTabName title={title} detail={detail} />
          </button>
        )}
        {unsaved && (
          <span id={unsavedId} className="iv-visually-hidden">
            Unsaved edits
          </span>
        )}
        <button
          type="button"
          className="iv-sub-view-card__close"
          tabIndex={-1}
          aria-hidden
          aria-label={`Close ${label}`}
          onClick={() => void onClose()}
        >
          <span className="iv-sub-view-card__unsaved" aria-hidden />
          <Icon name="x" size={12} />
        </button>
      </div>
    </ContextMenu>
  )
}

export function SubViewTabs({
  sessionId,
  workingFolder,
  subViews,
  selected,
  fullWidth,
  onSession,
  harnessMark,
  isUnsaved,
  closeFile,
  closeMany,
  showSession,
}: {
  sessionId: string
  workingFolder: string
  subViews: ReadonlyArray<SubView>
  selected: SubView
  fullWidth: boolean
  onSession: boolean
  harnessMark: MarkName
  isUnsaved: (subView: SubView) => boolean
  closeFile: (subView: SubView) => Promise<void>
  closeMany: (subViews: ReadonlyArray<SubView>) => Promise<void>
  showSession: () => Promise<void>
}) {
  const open = useAtomSet(openSubViewAtom)
  return (
    <div
      className="iv-sub-view-card__tabs"
      role="tablist"
      aria-label="Open files"
      onKeyDown={moveFocus}
    >
      {fullWidth && (
        <>
          <div
            className="iv-sub-view-card__item"
            role="presentation"
            data-selected={onSession || undefined}
          >
            <button
              type="button"
              role="tab"
              className="iv-sub-view-card__tab iv-sub-view-card__tab--session"
              aria-selected={onSession}
              tabIndex={onSession ? 0 : -1}
              onClick={() => void showSession()}
            >
              <span className="iv-sub-view-card__icon" aria-hidden>
                <HarnessMark mark={harnessMark} size={14} />
              </span>
              <span className="iv-sub-view-card__name">Session</span>
            </button>
          </div>
          <span className="iv-sub-view-card__separator" aria-hidden />
        </>
      )}
      <div className="iv-sub-view-card__scroll" role="presentation">
        {subViews.map((subView, index) => (
          <SubViewTab
            key={subViewKey(subView)}
            sessionId={sessionId}
            workingFolder={workingFolder}
            subView={subView}
            selected={!onSession && sameSubView(subView, selected)}
            unsaved={isUnsaved(subView)}
            onOpen={() => open({ sessionId, workingFolder, subView })}
            onClose={() => closeFile(subView)}
            onCloseMany={(scope) => void closeMany(closeScopeOf(subViews, scope, index))}
          />
        ))}
      </div>
    </div>
  )
}

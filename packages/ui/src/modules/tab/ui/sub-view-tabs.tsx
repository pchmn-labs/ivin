import { useAtomSet } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import { useState } from "react"
import type { ReorderItem } from "@ivin/plugin-api/ui"
import { useDragReorder } from "../../../core/components/drag-reorder/drag-reorder.ts"
import { HarnessMark, type MarkName } from "../../../core/components/harness-mark/harness-mark.tsx"
import { ContextMenu, Icon, TextField } from "@ivin/kit"
import { Tab, TabList } from "../../../core/components/tab/tab.tsx"
import {
  openWithDefaultApp,
  desktopPlatform,
  showInFolder,
} from "../../file/adapters/show-in-folder.ts"
import { absoluteFilePath, fileOpeningItems } from "../../file/rules/show-in-folder.ts"
import { copyPathItems } from "../../file/rules/copy-path.ts"
import { copyText } from "../../../shared/adapters/clipboard.ts"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { tabMenu, useMoveTo } from "../../view/hooks/use-move-to.ts"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import { openSubViewAtom } from "../atoms/open-sub-view.ts"
import { reorderSubViewsAtom } from "../atoms/reorder-sub-views.ts"
import { moveTab } from "../rules/reorder.ts"
import { closeScopeOf, type CloseScope } from "../rules/close-scope.ts"
import {
  editedFileOf,
  folderOf,
  pathOf,
  sameSubView,
  shownFileOf,
  subViewKey,
} from "../rules/sub-views.ts"

function SubViewTab({
  sessionId,
  workingFolder,
  subView,
  selected,
  unsaved,
  reorder,
  onOpen,
  onClose,
  onCloseMany,
}: {
  sessionId: string
  workingFolder: string
  subView: SubView
  selected: boolean
  unsaved: boolean
  reorder: ReorderItem
  onOpen: () => void
  onClose: () => Promise<void>
  onCloseMany: (scope: CloseScope) => void
}) {
  const { title, detail, label, icon, activity, rename } = useViewLook(sessionId, subView)
  const showActivity = !selected && activity !== undefined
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
  const folder = folderOf(subView) ?? workingFolder
  const runOnFile = (action: (path: string) => Promise<string | null>) => {
    if (file === null) return
    void action(absoluteFilePath(folder, file)).then((problem) => {
      if (problem !== null) notify({ message: problem })
    })
  }
  const shownFile = shownFileOf(subView)
  const copyItems =
    shownFile === null
      ? []
      : copyPathItems(
          folder,
          shownFile,
          (text) =>
            void copyText(text).catch(() =>
              notify({ message: "The path could not be copied to the clipboard." }),
            ),
        )
  const fileItems = [
    ...copyItems,
    ...(file === null
      ? []
      : fileOpeningItems(
          desktopPlatform(),
          file,
          () => runOnFile(openWithDefaultApp),
          () => runOnFile(showInFolder),
        )),
  ]
  return (
    <ContextMenu
      items={tabMenu({
        rename: startRename,
        items: fileItems,
        moveTo,
        close: () => void onClose(),
        closeMany: onCloseMany,
        noun: "files",
      })}
    >
      <Tab
        {...reorder}
        look="row"
        selected={selected}
        labelledIcon={showActivity}
        icon={
          showActivity ? (
            <span className="iv-sub-view-card__activity">
              <Icon name={activity.icon} size={14} label={activity.label} />
            </span>
          ) : (
            icon
          )
        }
        title={title}
        detail={detail}
        hint={pathOf(subView) ?? title}
        unsaved={unsaved}
        editor={
          draft === null ? undefined : (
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
          )
        }
        close={{ label, onClose: () => void onClose() }}
        onSelect={onOpen}
        onDoubleClick={startRename}
        tabProps={{
          "data-view-tab": subViewKey(subView),
          "data-movable": moveTo.length > 0 ? "" : undefined,
        }}
      />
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
  const reorder = useAtomSet(reorderSubViewsAtom)
  const keys = subViews.map(subViewKey)
  const drag = useDragReorder({
    axis: "x",
    keys,
    onMove: (moved, target, placement) =>
      reorder({ sessionId, workingFolder, keys: moveTab(keys, moved, target, placement) }),
  })
  return (
    <TabList aria-label="Open files">
      {fullWidth && (
        <>
          <Tab
            look="row"
            className="iv-sub-view-card__session"
            selected={onSession}
            icon={<HarnessMark mark={harnessMark} size={14} />}
            title="Session"
            onSelect={() => void showSession()}
          />
          <span className="iv-sub-view-card__separator" aria-hidden />
        </>
      )}
      <div className="iv-sub-view-card__scroll" role="presentation">
        {subViews.map((subView, index) => (
          <SubViewTab
            key={keys[index]}
            sessionId={sessionId}
            workingFolder={workingFolder}
            subView={subView}
            selected={!onSession && sameSubView(subView, selected)}
            unsaved={isUnsaved(subView)}
            reorder={drag.item(keys[index]!)}
            onOpen={() => open({ sessionId, workingFolder, subView })}
            onClose={() => closeFile(subView)}
            onCloseMany={(scope) => void closeMany(closeScopeOf(subViews, scope, index))}
          />
        ))}
      </div>
    </TabList>
  )
}

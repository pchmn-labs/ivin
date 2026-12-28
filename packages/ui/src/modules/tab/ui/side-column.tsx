import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import { subViewKey, type SubView } from "@ivin/contracts/tab"
import { ContextMenu, ErrorMessage, Icon, IconButton, Menu } from "@ivin/kit"
import { Exit } from "effect"
import { useContext, useEffect, useId, useRef, useState } from "react"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { ResizeHandle } from "../../../core/components/resize-handle/resize-handle.tsx"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { useCommandKeys } from "../../keybinding/hooks/use-key-hint.ts"
import { focusViewTab } from "../../view/adapters/view-tabs.ts"
import { closingOf, confirmViewClosing } from "../../view/atoms/confirm-closing.ts"
import { tabMenu, useMoveTo } from "../../view/hooks/use-move-to.ts"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import { ViewBody } from "../../view/ui/view-body.tsx"
import { sideColumnHasRoom } from "../adapters/side-column-room.ts"
import { closeSideViewAtom } from "../atoms/close-side-view.ts"
import { foldSideViewAtom } from "../atoms/fold-side-view.ts"
import { sideColumnOf } from "../atoms/get-side-column.ts"
import { hideSideColumnAtom } from "../atoms/hide-side-column.ts"
import { sideViewOpenedAtom } from "../atoms/open-side-view.ts"
import "./side-column.css"

const COLUMN_MIN = 240

const pixels = (value: string) => parseFloat(value) || 0

const columnMax = (column: HTMLElement) => {
  const columns = column.closest(".iv-tab-view__columns")
  const split = columns?.querySelector(".iv-tab-view__split")
  if (columns == null || split == null) return COLUMN_MIN
  return (
    columns.clientWidth -
    pixels(getComputedStyle(split).minWidth) -
    pixels(getComputedStyle(columns).columnGap)
  )
}

interface Failure {
  readonly message: string
  readonly retry: () => void
}

function SideView({
  sessionId,
  workingFolder,
  view,
  folded,
  onFold,
  onClose,
  onHide,
}: {
  sessionId: string
  workingFolder: string
  view: SubView
  folded: boolean
  onFold: (folded: boolean) => void
  onClose: (focusNext: boolean) => void
  onHide: () => void
}) {
  const section = useRef<HTMLElement>(null)
  const bodyId = useId()
  const { title, detail, label, icon } = useViewLook(sessionId, view)
  const moveTo = useMoveTo(sessionId, workingFolder, view, "side")
  const hideKey = useCommandKeys()("view.toggleSideColumn")
  const items = [
    ...tabMenu({ moveTo, close: () => onClose(true) }),
    "separator" as const,
    {
      label: "Hide side column",
      onSelect: onHide,
      ...(hideKey !== null && { hint: hideKey.label }),
    },
  ]
  return (
    <section
      ref={section}
      className="iv-side-view"
      aria-label={label}
      data-view-frame="side"
      data-folded={folded || undefined}
    >
      <ContextMenu items={items}>
        <header className="iv-side-view__header">
          <h2 className="iv-side-view__heading">
            <button
              type="button"
              className="iv-side-view__fold"
              aria-expanded={!folded}
              aria-controls={bodyId}
              title={label}
              data-view-tab={subViewKey(view)}
              data-movable={moveTo.length > 0 ? "" : undefined}
              onClick={() => onFold(!folded)}
            >
              <span className="iv-side-view__chevron" aria-hidden="true">
                <Icon name="chevron-right" size={12} />
              </span>
              <span className="iv-side-view__icon" aria-hidden="true">
                {icon}
              </span>
              <span className="iv-side-view__title">
                {title}
                {detail !== null && <span className="iv-side-view__detail"> {detail}</span>}
              </span>
            </button>
          </h2>
          <Menu
            align="end"
            items={items}
            trigger={<IconButton icon="ellipsis" label={`Actions of ${label}`} size="sm" />}
          />
        </header>
      </ContextMenu>
      {/* Kept mounted while folded, so the view keeps its scroll and what the user typed in it. */}
      <div id={bodyId} className="iv-side-view__body" hidden={folded}>
        <ViewBody
          sessionId={sessionId}
          view={view}
          placement="side"
          close={() => onClose(section.current?.contains(document.activeElement) ?? false)}
        />
      </div>
    </section>
  )
}

export function SideColumn({
  sessionId,
  workingFolder,
  focusBeside,
}: {
  sessionId: string
  workingFolder: string
  // Where the focus goes when what held it leaves the column.
  focusBeside: () => void
}) {
  const { views, hidden } = useAtomValue(sideColumnOf(sessionId, workingFolder).value)
  const registry = useContext(RegistryContext)
  const column = useRef<HTMLElement>(null)
  const close = useAtomSet(closeSideViewAtom, { mode: "promiseExit" })
  const fold = useAtomSet(foldSideViewAtom, { mode: "promiseExit" })
  const hide = useAtomSet(hideSideColumnAtom, { mode: "promiseExit" })
  const [failure, setFailure] = useState<Failure | null>(null)

  const opened = useAtomValue(sideViewOpenedAtom)
  const seen = useRef(opened)
  useEffect(() => {
    if (seen.current === opened) return
    seen.current = opened
    if (opened?.sessionId === sessionId) sideColumnHasRoom(sessionId)
  }, [opened, sessionId])

  const closeNow = async (view: SubView, focusNext: boolean) => {
    setFailure(null)
    // Read first: the view's closing is gone once it has closed.
    const closing = closingOf(registry, sessionId, view)
    const index = views.findIndex((open) => subViewKey(open.view) === subViewKey(view))
    const next = views[index + 1] ?? views[index - 1]
    const exit = await close({ sessionId, workingFolder, view })
    if (Exit.isFailure(exit))
      return setFailure({
        message: "The view could not be closed. Retry.",
        retry: () => void closeNow(view, focusNext),
      })
    closing?.onClose?.()
    if (!focusNext) return
    if (next === undefined) focusBeside()
    else focusViewTab(subViewKey(next.view))
  }

  const closeView = async (view: SubView, focusNext: boolean) => {
    if (await confirmViewClosing(registry, sessionId, view)) await closeNow(view, focusNext)
  }

  const setFolded = async (view: SubView, folded: boolean) => {
    setFailure(null)
    const exit = await fold({ sessionId, workingFolder, view, folded })
    if (Exit.isFailure(exit))
      setFailure({
        message: `The view could not be ${folded ? "folded" : "unfolded"}. Retry.`,
        retry: () => void setFolded(view, folded),
      })
  }

  const setHidden = async (to: boolean, moveFocus: boolean) => {
    setFailure(null)
    const exit = await hide({ sessionId, workingFolder, hidden: to })
    // Not before: a menu that closes gives the focus back to its button.
    if (moveFocus) focusBeside()
    if (Exit.isFailure(exit))
      notify({ message: `The side column could not be ${to ? "hidden" : "shown"}.` })
  }

  useCommandHandler(
    "view.toggleSideColumn",
    () => {
      if (!sideColumnHasRoom(sessionId) && !hidden) return
      void setHidden(!hidden, column.current?.contains(document.activeElement) ?? false)
    },
    views.length > 0,
  )

  return (
    <div className="iv-side-column-room">
      {views.length > 0 && (
        // Kept mounted while hidden, as a folded view is.
        <section ref={column} className="iv-side-column" aria-label="Side column" hidden={hidden}>
          <ResizeHandle
            label="Resize the side column"
            edge="left"
            property="--iv-side-column-width"
            name="side-column"
            min={COLUMN_MIN}
            max={columnMax}
          />
          {failure !== null && (
            <div className="iv-side-column__failure">
              <ErrorMessage message={failure.message} onRetry={failure.retry} />
            </div>
          )}
          <div className="iv-side-column__views">
            {views.map(({ view, folded }) => (
              <SideView
                key={subViewKey(view)}
                sessionId={sessionId}
                workingFolder={workingFolder}
                view={view}
                folded={folded}
                onFold={(to) => void setFolded(view, to)}
                onClose={(focusNext) => void closeView(view, focusNext)}
                onHide={() => void setHidden(true, true)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

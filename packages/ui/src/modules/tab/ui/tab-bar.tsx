import { RegistryContext, useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { AtomRegistry } from "effect/reactivity"
import { pageTabKey, subViewKey, tabKey, type SubView } from "@ivin/contracts/tab"
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { Dialog } from "../../../core/components/dialog/dialog.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { ContextMenu } from "../../../core/components/menu/menu.tsx"
import { useCommandHandler, useCommandHandlers } from "../../command/hooks/use-command-handler.ts"
import { unsavedPathsOf } from "../../file/atoms/file-edit.ts"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { isAgentBusy } from "../../session/rules/is-running.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { useStartSession } from "../../session/hooks/use-start-session.ts"
import { useSessionActions } from "../../session/hooks/use-session-actions.ts"
import { NewSessionButton } from "../../session/ui/new-session-button.tsx"
import { SessionCardTrigger } from "../../session/ui/session-card.tsx"
import { SessionMark } from "../../session/ui/session-mark.tsx"
import { ConfirmationLists } from "../../session/ui/confirmation-lists.tsx"
import { busyTerminalTitles } from "../../terminal/atoms/busy-terminals.ts"
import { terminalsOf } from "../../terminal/atoms/watch-terminals.ts"
import { Slot } from "../../../app/slot-renderer.tsx"
import { closeTabAtom } from "../atoms/close-tab.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { openTabAtom } from "../atoms/open-tab.ts"
import { reorderTabsAtom } from "../atoms/reorder-tabs.ts"
import { closeManyItems, tabMenu, useMoveOutsideSessionTo } from "../../view/hooks/use-move-to.ts"
import { closingOf } from "../../view/atoms/confirm-closing.ts"
import { useClosePage } from "../hooks/use-close-page.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import { OwnedViewLives } from "../../view/ui/view-lives.tsx"
import { closePageAtom } from "../atoms/close-page.ts"
import { openPageAtom } from "../atoms/open-page.ts"
import { selectedTabKey } from "../rules/close-tabs.ts"
import { closeScopeOf, type CloseScope } from "../rules/close-scope.ts"
import { closePrompt, needsClosePrompt, type TabClosing } from "../rules/close-prompt.ts"
import { moveBy, moveTab } from "../rules/reorder.ts"
import "./tab-bar.css"

type Placement = "before" | "after"

const closingOfTab = async (
  registry: AtomRegistry.AtomRegistry,
  projectPath: string,
  sessionId: string,
): Promise<TabClosing | null> => {
  const session = registry.get(sessionsOf(projectPath).item(sessionId))
  if (!session) return null
  return {
    sessionTitle: session.title,
    stopsAgent: registry.get(settingsAtom).tabs.stopAgentOnClose && isAgentBusy(session.status),
    unsaved: registry.get(unsavedPathsOf(sessionId)),
    busyTerminals: await busyTerminalTitles(registry, sessionId),
  }
}

interface TabItemProps {
  projectPath: string
  selected: boolean
  focusable: boolean
  drop: Placement | undefined
  onDragStart: () => void
  onDragOver: (placement: Placement) => void
  onDrop: () => void
  onDragEnd: () => void
  onCloseMany: (scope: CloseScope) => void
}

const placementAt = (event: DragEvent<HTMLDivElement>): Placement => {
  const box = event.currentTarget.getBoundingClientRect()
  return event.clientX < box.left + box.width / 2 ? "before" : "after"
}

// The draggable frame of a tab, which a middle click closes.
const tabFrameProps = (
  key: string,
  { selected, drop, onDragStart, onDragOver, onDrop, onDragEnd }: TabItemProps,
  requestClose: () => void,
) => ({
  className: "iv-tab-bar__item",
  role: "presentation",
  draggable: true,
  "data-selected": selected || undefined,
  "data-drop": drop,
  "data-testid": "tab",
  onDragStart: (event: DragEvent<HTMLDivElement>) => {
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", key)
    onDragStart()
  },
  onDragOver: (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    onDragOver(placementAt(event))
  },
  onDrop: (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    onDrop()
  },
  onDragEnd,
  onMouseDown: (event: { button: number; preventDefault: () => void }) => {
    // Stops the browser's middle-click autoscroll.
    if (event.button === 1) event.preventDefault()
  },
  onAuxClick: (event: { button: number; preventDefault: () => void }) => {
    if (event.button !== 1) return
    event.preventDefault()
    requestClose()
  },
})

function TabCloseButton({ label, onClose }: { label: string; onClose: () => void }) {
  return (
    <button
      type="button"
      className="iv-tab-bar__close"
      tabIndex={-1}
      aria-hidden
      aria-label={`Close ${label}`}
      data-testid="tab-close"
      onClick={onClose}
    >
      <Icon name="x" size={14} />
    </button>
  )
}

function PageTabItem({ page, ...props }: TabItemProps & { page: SubView }) {
  const { projectPath, selected, focusable, onCloseMany } = props
  const owner = pageOwner(projectPath)
  const { title, label, icon } = useViewLook(owner, page)
  const moveTo = useMoveOutsideSessionTo(page, "page")
  const openPage = useAtomSet(openPageAtom)
  const closePage = useClosePage(projectPath)
  const item = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) item.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [selected])
  const requestClose = () => closePage(page)
  useCommandHandler("tab.close", () => void requestClose(), selected)
  return (
    <ContextMenu
      items={[
        ...tabMenu(moveTo, () => void requestClose()),
        ...closeManyItems(onCloseMany, "tabs"),
      ]}
    >
      <div ref={item} {...tabFrameProps(pageTabKey(page), props, () => void requestClose())}>
        <button
          type="button"
          role="tab"
          className="iv-tab-bar__tab"
          aria-selected={selected}
          tabIndex={focusable ? 0 : -1}
          data-view-tab={subViewKey(page)}
          data-movable={moveTo.length > 0 ? "" : undefined}
          onClick={() => openPage({ projectPath, page })}
        >
          <span className="iv-tab-bar__icon" aria-hidden>
            {icon}
          </span>
          <span className="iv-tab-bar__title" data-testid="tab-title" title={label}>
            {title}
          </span>
        </button>
        <TabCloseButton label={title} onClose={() => void requestClose()} />
      </div>
    </ContextMenu>
  )
}

function TabItem({ sessionId, ...props }: TabItemProps & { sessionId: string }) {
  const { projectPath, selected, focusable, onCloseMany } = props
  const session = useAtomValue(sessionsOf(projectPath).item(sessionId))
  const openTab = useAtomSet(openTabAtom)
  const closeTab = useAtomSet(closeTabAtom)
  // Both mounted, or the feed's writes to the unmounted one are dropped and a close never asks.
  useAtomMount(terminalsOf(sessionId).items)
  useAtomMount(terminalsOf(sessionId).loaded)
  const [confirming, setConfirming] = useState(false)
  // Read when the user closes, kept while the prompt fades out.
  const [closing, setClosing] = useState<TabClosing | null>(null)
  const registry = useContext(RegistryContext)
  const actions = useSessionActions(session, false)
  const item = useRef<HTMLDivElement>(null)
  const present = session !== undefined
  useEffect(() => {
    if (selected && present) item.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [selected, present])
  const requestClose = async () => {
    const next = await closingOfTab(registry, projectPath, sessionId)
    if (next === null) return
    setClosing(next)
    if (needsClosePrompt(next)) setConfirming(true)
    else closeTab({ projectPath, sessionId })
  }
  useCommandHandler("tab.close", () => void requestClose(), selected && present)
  if (!session) return null

  const prompt = closing === null ? null : closePrompt(closing)

  return (
    <>
      <SessionCardTrigger session={session} place="tab">
        <ContextMenu
          items={[
            { label: "Close", onSelect: () => void requestClose() },
            ...closeManyItems(onCloseMany, "tabs"),
            "separator",
            ...actions.items,
          ]}
        >
          <div ref={item} {...tabFrameProps(sessionId, props, () => void requestClose())}>
            <button
              type="button"
              role="tab"
              className="iv-tab-bar__tab"
              aria-selected={selected}
              tabIndex={focusable ? 0 : -1}
              onClick={() => openTab({ sessionId })}
            >
              <SessionMark
                status={session.status}
                waitingFor={session.waitingFor}
                harness={session.harness}
                tasks={session.backgroundTasks}
              />
              <span className="iv-tab-bar__title" data-testid="tab-title" title={session.title}>
                {session.title}
              </span>
              <span className="iv-tab-bar__badge">
                <Slot slot="session.badge" props={{ session }} />
              </span>
            </button>
            <TabCloseButton label={session.title} onClose={() => void requestClose()} />
          </div>
        </ContextMenu>
      </SessionCardTrigger>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={prompt?.title ?? ""}
        description={prompt?.description ?? ""}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirming(false)
                closeTab({ projectPath, sessionId, discardEdits: true })
              }}
            >
              {prompt?.confirm}
            </Button>
          </>
        }
      >
        {prompt && <ConfirmationLists lists={prompt.lists} />}
      </Dialog>
    </>
  )
}

const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
  const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const current = tabs.indexOf(document.activeElement as HTMLButtonElement)
  const target =
    event.key === "ArrowLeft"
      ? current - 1
      : event.key === "ArrowRight"
        ? current + 1
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : -1
  const next = tabs[target]
  if (current < 0 || next === undefined || target === current) return
  event.preventDefault()
  next.focus()
  next.click()
}

export function TabBar({ projectPath }: { projectPath: string }) {
  useAtomMount(sessionsOf(projectPath).ids)
  const bar = useAtomValue(tabsOf(projectPath).value)
  const { tabs, selectedSessionId } = bar
  const selectedKey = selectedTabKey(bar)
  const keys = tabs.map(tabKey)
  const reorder = useAtomSet(reorderTabsAtom)
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<{ key: string; placement: Placement } | null>(null)

  const end = () => {
    setDragged(null)
    setOver(null)
  }

  const drop = () => {
    if (dragged !== null && over !== null) {
      const next = moveTab(keys, dragged, over.key, over.placement)
      if (next.some((key, index) => key !== keys[index])) reorder({ projectPath, keys: next })
    }
    end()
  }

  const step = (by: -1 | 1) => {
    if (selectedKey === null) return
    const next = moveBy(keys, selectedKey, by)
    if (next !== null) reorder({ projectPath, keys: next })
  }
  const registry = useContext(RegistryContext)
  const closeTabAndWait = useAtomSet(closeTabAtom, { mode: "promiseExit" })
  const closePageAndWait = useAtomSet(closePageAtom, { mode: "promiseExit" })
  const closeMany = async (scope: CloseScope, from: number) => {
    // A tab that needs the close prompt stays: the prompt handles one tab at a time.
    for (const tab of closeScopeOf(tabs, scope, from)) {
      if (tab.kind === "page") {
        const owner = pageOwner(projectPath)
        if (closingOf(registry, owner, tab.page)?.confirmation != null) continue
        const closing = closingOf(registry, owner, tab.page)
        await closePageAndWait({ projectPath, page: tab.page })
        closing?.onClose?.()
        continue
      }
      const closing = await closingOfTab(registry, projectPath, tab.sessionId)
      if (closing !== null && !needsClosePrompt(closing))
        await closeTabAndWait({ projectPath, sessionId: tab.sessionId })
    }
  }
  const startSession = useStartSession()
  const { tabs: tabSettings } = useAtomValue(settingsAtom)
  const newTabAfter =
    tabSettings.newTabPosition === "afterCurrent" ? (selectedSessionId ?? undefined) : undefined
  useCommandHandlers({
    "tab.moveLeft": () => step(-1),
    "tab.moveRight": () => step(1),
    "tab.new": () => void startSession(projectPath, newTabAfter),
  })

  const focusableKey = selectedKey ?? keys[0]
  const pages = tabs.flatMap((tab) => (tab.kind === "page" ? [tab.page] : []))

  return (
    <div className="iv-tab-bar">
      <div className="iv-tab-bar__list" role="tablist" aria-label="Open tabs" onKeyDown={moveFocus}>
        {tabs.map((tab, index): ReactNode => {
          const key = keys[index]!
          const props: TabItemProps = {
            projectPath,
            selected: key === selectedKey,
            focusable: key === focusableKey,
            drop: over?.key === key && dragged !== key ? over.placement : undefined,
            onDragStart: () => setDragged(key),
            onDragOver: (placement) => {
              if (dragged !== null) setOver({ key, placement })
            },
            onDrop: drop,
            onDragEnd: end,
            onCloseMany: (scope) => void closeMany(scope, index),
          }
          return tab.kind === "session" ? (
            <TabItem key={key} sessionId={tab.sessionId} {...props} />
          ) : (
            <PageTabItem key={key} page={tab.page} {...props} />
          )
        })}
      </div>
      <NewSessionButton projectPath={projectPath} icon="plus" size="sm" after={newTabAfter} />
      <OwnedViewLives owner={pageOwner(projectPath)} sessionId={null} views={pages} />
    </div>
  )
}

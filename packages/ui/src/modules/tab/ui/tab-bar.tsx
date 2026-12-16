import { RegistryContext, useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { AtomRegistry } from "effect/reactivity"
import { subViewKey, tabKey, type SubView } from "@ivin/contracts/tab"
import { useContext, useState, type ReactNode } from "react"
import type { ReorderItem } from "@ivin/plugin-api/ui"
import { Button } from "../../../core/components/button/button.tsx"
import { Dialog } from "../../../core/components/dialog/dialog.tsx"
import { ContextMenu } from "../../../core/components/menu/menu.tsx"
import { Tab, TabList } from "../../../core/components/tab/tab.tsx"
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
import { tabMenu, useMoveOutsideSessionTo } from "../../view/hooks/use-move-to.ts"
import { closingOf } from "../../view/atoms/confirm-closing.ts"
import { useClosePage } from "../hooks/use-close-page.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import { OwnedViewLives } from "../../view/ui/view-lives.tsx"
import { closePageAtom } from "../atoms/close-page.ts"
import { openPageAtom } from "../atoms/open-page.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"
import { closeScopeOf, type CloseScope } from "../rules/close-scope.ts"
import { closePrompt, needsClosePrompt, type TabClosing } from "../rules/close-prompt.ts"
import { moveBy } from "../rules/reorder.ts"
import {
  GO_TO_TAB_NUMBERS,
  goToTabCommand,
  tabToSelect,
  type TabTarget,
} from "../rules/tab-to-select.ts"
import { useMoveTab } from "../hooks/use-move-tab.ts"
import { useDragReorder } from "../../../core/components/drag-reorder/drag-reorder.ts"
import "./tab-bar.css"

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
  reorder: ReorderItem
  onCloseMany: (scope: CloseScope) => void
}

function PageTabItem({ page, ...props }: TabItemProps & { page: SubView }) {
  const { projectPath, selected, focusable, onCloseMany } = props
  const owner = pageOwner(projectPath)
  const { title, label, icon } = useViewLook(owner, page)
  const moveTo = useMoveOutsideSessionTo(page, "page")
  const openPage = useAtomSet(openPageAtom)
  const closePage = useClosePage(projectPath)
  const requestClose = () => void closePage(page)
  useCommandHandler("tab.close", requestClose, selected)
  return (
    <ContextMenu items={tabMenu({ moveTo, close: requestClose, closeMany: onCloseMany })}>
      <Tab
        {...props.reorder}
        data-testid="tab"
        look="bar"
        selected={selected}
        focusable={focusable}
        icon={icon}
        title={title}
        hint={label}
        close={{ label: title, onClose: requestClose }}
        onSelect={() => openPage({ projectPath, page })}
        tabProps={{
          "data-view-tab": subViewKey(page),
          "data-movable": moveTo.length > 0 ? "" : undefined,
        }}
      />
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
  const requestClose = async () => {
    const next = await closingOfTab(registry, projectPath, sessionId)
    if (next === null) return
    setClosing(next)
    if (needsClosePrompt(next)) setConfirming(true)
    else closeTab({ projectPath, sessionId })
  }
  useCommandHandler("tab.close", () => void requestClose(), selected && session !== undefined)
  if (!session) return null

  const prompt = closing === null ? null : closePrompt(closing)

  return (
    <>
      <SessionCardTrigger session={session} place="tab">
        <ContextMenu
          items={tabMenu({
            items: actions.items,
            close: () => void requestClose(),
            closeMany: onCloseMany,
          })}
        >
          <Tab
            {...props.reorder}
            data-testid="tab"
            look="bar"
            selected={selected}
            focusable={focusable}
            icon={
              <SessionMark
                status={session.status}
                waitingFor={session.waitingFor}
                harness={session.harness}
                projectPath={session.projectPath}
                sessionId={session.id}
                unseen={session.unseen}
                tasks={session.backgroundTasks}
              />
            }
            labelledIcon
            title={session.title}
            hint={session.title}
            badge={<Slot slot="session.badge" props={{ session }} />}
            close={{ label: session.title, onClose: () => void requestClose() }}
            onSelect={() => openTab({ sessionId })}
          />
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

export function TabBar({ projectPath }: { projectPath: string }) {
  useAtomMount(sessionsOf(projectPath).ids)
  const bar = useAtomValue(tabsOf(projectPath).value)
  const { tabs } = bar
  const selectedKey = selectedTabKey(bar)
  const keys = tabs.map(tabKey)
  const reorder = useAtomSet(reorderTabsAtom)
  const drag = useDragReorder({ axis: "x", keys, onMove: useMoveTab(projectPath) })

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
        const closing = closingOf(registry, pageOwner(projectPath), tab.page)
        if (closing?.confirmation != null) continue
        await closePageAndWait({ projectPath, page: tab.page })
        closing?.onClose?.()
        continue
      }
      const closing = await closingOfTab(registry, projectPath, tab.sessionId)
      if (closing !== null && !needsClosePrompt(closing))
        await closeTabAndWait({ projectPath, sessionId: tab.sessionId })
    }
  }
  const openTab = useAtomSet(openTabAtom)
  const openPage = useAtomSet(openPageAtom)
  const selectTab = (target: TabTarget) => {
    const index = tabToSelect(keys.length, keys.indexOf(selectedKey ?? ""), target)
    const tab = index === null ? undefined : tabs[index]
    if (tab?.kind === "session") openTab({ sessionId: tab.sessionId })
    else if (tab?.kind === "page") openPage({ projectPath, page: tab.page })
  }
  const startSession = useStartSession()
  const { tabs: tabSettings } = useAtomValue(settingsAtom)
  const newTabAfter =
    tabSettings.newTabPosition === "afterCurrent" ? (selectedKey ?? undefined) : undefined
  useCommandHandlers({
    "tab.moveLeft": () => step(-1),
    "tab.moveRight": () => step(1),
    "tab.new": () => void startSession(projectPath, newTabAfter),
    "tab.next": () => selectTab({ by: 1 }),
    "tab.previous": () => selectTab({ by: -1 }),
    "tab.goToLast": () => selectTab("last"),
    ...Object.fromEntries(
      GO_TO_TAB_NUMBERS.map((n) => [goToTabCommand(n), () => selectTab({ at: n - 1 })]),
    ),
  })

  const focusableKey = selectedKey ?? keys[0]
  const pages = tabs.flatMap((tab) => (tab.kind === "page" ? [tab.page] : []))

  return (
    <div className="iv-tab-bar">
      <TabList className="iv-tab-bar__list" aria-label="Open tabs">
        {tabs.map((tab, index): ReactNode => {
          const key = keys[index]!
          const props: TabItemProps = {
            projectPath,
            selected: key === selectedKey,
            focusable: key === focusableKey,
            reorder: drag.item(key),
            onCloseMany: (scope) => void closeMany(scope, index),
          }
          return tab.kind === "session" ? (
            <TabItem key={key} sessionId={tab.sessionId} {...props} />
          ) : (
            <PageTabItem key={key} page={tab.page} {...props} />
          )
        })}
      </TabList>
      <NewSessionButton projectPath={projectPath} icon="plus" size="sm" after={newTabAfter} />
      <OwnedViewLives owner={pageOwner(projectPath)} sessionId={null} views={pages} />
    </div>
  )
}

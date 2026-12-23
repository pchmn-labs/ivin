import { RegistryContext, useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import {
  pageTabKey,
  subViewKey,
  tabKey,
  type SubView,
  type Tab as ContractTab,
} from "@ivin/contracts/tab"
import { groupOfKey } from "@ivin/contracts/tab-groups"
import { useContext } from "react"
import type { ReorderItem, Tab as ApiTab } from "@ivin/plugin-api/ui"
import { ContextMenu } from "@ivin/kit"
import { Tab } from "../../../core/components/tab/tab.tsx"
import { Slot } from "../../../app/slot-renderer.tsx"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { useSessionActions } from "../../session/hooks/use-session-actions.ts"
import { SessionCardTrigger } from "../../session/ui/session-card.tsx"
import { SessionMark } from "../../session/ui/session-mark.tsx"
import { terminalsOf } from "../../terminal/atoms/watch-terminals.ts"
import { closingOf } from "../../view/atoms/confirm-closing.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { tabMenu, useMoveOutsideSessionTo } from "../../view/hooks/use-move-to.ts"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import { closePageAtom } from "../atoms/close-page.ts"
import { closeTabAtom } from "../atoms/close-tab.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { openPageAtom } from "../atoms/open-page.ts"
import { openTabAtom } from "../atoms/open-tab.ts"
import { useTabGroupItems } from "../hooks/use-group-actions.ts"
import { closingOfTab, useRequestCloseTab } from "../hooks/use-request-close-tab.ts"
import { apiTabKey } from "../rules/api-tab.ts"
import { closeScopeOf, type CloseScope } from "../rules/close-scope.ts"
import { needsClosePrompt } from "../rules/close-prompt.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"

interface TabItemProps {
  selected: boolean
  focusable: boolean
  // In a folded group, a tab is its icon alone.
  iconOnly: boolean
  reorder: ReorderItem | undefined
  requestClose: () => void
  onCloseMany: (scope: CloseScope) => void
}

function PageTabItem({
  projectPath,
  page,
  ...props
}: TabItemProps & { projectPath: string; page: SubView }) {
  const { selected, focusable, iconOnly, requestClose, onCloseMany } = props
  const owner = pageOwner(projectPath)
  const { title, label, icon } = useViewLook(owner, page)
  const moveTo = useMoveOutsideSessionTo(page, "page")
  const openPage = useAtomSet(openPageAtom)
  const items = useTabGroupItems(projectPath, pageTabKey(page), "bar")
  return (
    <ContextMenu items={tabMenu({ items, moveTo, close: requestClose, closeMany: onCloseMany })}>
      <Tab
        {...props.reorder}
        data-testid="tab"
        look="bar"
        selected={selected}
        focusable={focusable}
        icon={icon}
        title={title}
        hint={label}
        iconOnly={iconOnly}
        {...(!iconOnly && { close: { label: title, onClose: requestClose } })}
        onSelect={() => openPage({ projectPath, page })}
        tabProps={{
          title: iconOnly ? title : undefined,
          "data-view-tab": subViewKey(page),
          "data-movable": moveTo.length > 0 ? "" : undefined,
        }}
      />
    </ContextMenu>
  )
}

function SessionTabItem({
  projectPath,
  sessionId,
  ...props
}: TabItemProps & { projectPath: string; sessionId: string }) {
  const { selected, focusable, iconOnly, requestClose, onCloseMany } = props
  const session = useAtomValue(sessionsOf(projectPath).item(sessionId))
  const openTab = useAtomSet(openTabAtom)
  // Both mounted, or the feed's writes to the unmounted one are dropped and a close never asks.
  useAtomMount(terminalsOf(sessionId).items)
  useAtomMount(terminalsOf(sessionId).loaded)
  const actions = useSessionActions(session, false)
  const groupItems = useTabGroupItems(projectPath, sessionId, "bar")
  if (!session) return null
  return (
    <SessionCardTrigger session={session} place="tab">
      <ContextMenu
        items={tabMenu({
          items: [...actions.items, "separator", ...groupItems],
          close: requestClose,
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
          iconOnly={iconOnly}
          {...(!iconOnly && {
            badge: <Slot slot="session.badge" props={{ session }} />,
            close: { label: session.title, onClose: requestClose },
          })}
          onSelect={() => openTab({ sessionId })}
        />
      </ContextMenu>
    </SessionCardTrigger>
  )
}

// Closes the tabs the scope names from `from`; one whose close asks first stays, the prompt asking for one tab at a time.
function useCloseMany(projectPath: string) {
  const registry = useContext(RegistryContext)
  const closeTabAndWait = useAtomSet(closeTabAtom, { mode: "promiseExit" })
  const closePageAndWait = useAtomSet(closePageAtom, { mode: "promiseExit" })
  return async (scope: CloseScope, from: number) => {
    const { tabs } = registry.get(tabsOf(projectPath).value)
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
}

// One tab of the project's tab bar; the bar's model says whether it is selected and where it stands.
export function BarTab({ tab, reorder }: { tab: ContractTab; reorder?: ReorderItem | undefined }) {
  const { projectPath } = tab
  const bar = useAtomValue(tabsOf(projectPath).value)
  const keys = bar.tabs.map(tabKey)
  const key = tabKey(tab)
  const selectedKey = selectedTabKey(bar)
  const requestClose = useRequestCloseTab()
  const closeMany = useCloseMany(projectPath)
  const props: TabItemProps = {
    selected: key === selectedKey,
    focusable: key === (selectedKey ?? keys[0]),
    iconOnly: groupOfKey(bar.groups, key)?.folded === true,
    reorder,
    requestClose: () => void requestClose(tab),
    onCloseMany: (scope) => void closeMany(scope, keys.indexOf(key)),
  }
  return tab.kind === "session" ? (
    <SessionTabItem projectPath={projectPath} sessionId={tab.sessionId} {...props} />
  ) : (
    <PageTabItem projectPath={projectPath} page={tab.page} {...props} />
  )
}

// The plugin API's `Tab`, which names a tab of the selected project as `useTabs` gives it.
export function HostTab({ tab, reorder }: { tab: ApiTab; reorder?: ReorderItem }) {
  const { tabs } = useAtomValue(tabsOf(tab.projectPath).value)
  const found = tabs.find((each) => tabKey(each) === apiTabKey(tab))
  if (found === undefined) return null
  return <BarTab tab={found} reorder={reorder} />
}

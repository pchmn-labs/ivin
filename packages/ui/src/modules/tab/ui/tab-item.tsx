import { useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import {
  pageTabKey,
  subViewKey,
  tabKey,
  type SubView,
  type Tab as ContractTab,
} from "@ivin/contracts/tab"
import { groupOfKey } from "@ivin/contracts/tab-groups"
import type { MouseEvent } from "react"
import type { MenuItem, ReorderItem, Tab as ApiTab } from "@ivin/plugin-api/ui"
import { ContextMenu } from "@ivin/kit"
import { Tab } from "../../../core/components/tab/tab.tsx"
import { Slot } from "../../../app/slot-renderer.tsx"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { useSessionActions } from "../../session/hooks/use-session-actions.ts"
import { SessionCardTrigger } from "../../session/ui/session-card.tsx"
import { SessionMark } from "../../session/ui/session-mark.tsx"
import { terminalsOf } from "../../terminal/atoms/watch-terminals.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { tabMenu, useMoveOutsideSessionTo } from "../../view/hooks/use-move-to.ts"
import { useViewLook } from "../../view/hooks/use-view-look.tsx"
import { tabsOf } from "../atoms/list-tabs.ts"
import { openPageAtom } from "../atoms/open-page.ts"
import { openTabAtom } from "../atoms/open-tab.ts"
import { useCloseWithoutAsking } from "../hooks/use-close-without-asking.ts"
import { useTabGroupItems } from "../hooks/use-group-actions.ts"
import { useRequestCloseTab } from "../hooks/use-request-close-tab.ts"
import { useSelectionMenu } from "../hooks/use-selection-menu.ts"
import { useTabSelection } from "../hooks/use-tab-selection.ts"
import { apiTabKey } from "../rules/api-tab.ts"
import { closeScopeOf, type CloseScope } from "../rules/close-scope.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"

interface TabItemProps {
  selected: boolean
  focusable: boolean
  // In a folded group, a tab is its icon alone.
  iconOnly: boolean
  reorder: ReorderItem | undefined
  requestClose: () => void
  onCloseMany: (scope: CloseScope) => void
  // Selected together with other tabs, whose menu replaces the tab's own.
  selectionMenu: ReadonlyArray<MenuItem> | null
  onClick: (event: MouseEvent, open: () => void) => void
  onContextMenu: () => void
}

const IN_SELECTION = "Selected together with other tabs"

function PageTabItem({
  projectPath,
  page,
  ...props
}: TabItemProps & { projectPath: string; page: SubView }) {
  const { selected, focusable, iconOnly, requestClose, onCloseMany, selectionMenu } = props
  const owner = pageOwner(projectPath)
  const { title, label, icon } = useViewLook(owner, page)
  const moveTo = useMoveOutsideSessionTo(page, "page")
  const openPage = useAtomSet(openPageAtom)
  const items = useTabGroupItems(projectPath, [pageTabKey(page)], "bar")
  return (
    <ContextMenu
      items={
        selectionMenu ?? tabMenu({ items, moveTo, close: requestClose, closeMany: onCloseMany })
      }
    >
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
        close={{ label: title, onClose: requestClose }}
        onSelect={(event) => props.onClick(event, () => openPage({ projectPath, page }))}
        onContextMenu={props.onContextMenu}
        inSelection={selectionMenu !== null}
        tabProps={{
          title: iconOnly ? title : undefined,
          "aria-description": selectionMenu === null ? undefined : IN_SELECTION,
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
  const { selected, focusable, iconOnly, requestClose, onCloseMany, selectionMenu } = props
  const session = useAtomValue(sessionsOf(projectPath).item(sessionId))
  const openTab = useAtomSet(openTabAtom)
  // Both mounted, or the feed's writes to the unmounted one are dropped and a close never asks.
  useAtomMount(terminalsOf(sessionId).items)
  useAtomMount(terminalsOf(sessionId).loaded)
  const actions = useSessionActions(session, false)
  const groupItems = useTabGroupItems(projectPath, [sessionId], "bar")
  if (!session) return null
  return (
    <SessionCardTrigger session={session} place="tab">
      <ContextMenu
        items={
          selectionMenu ??
          tabMenu({
            items: [...actions.items, "separator", ...groupItems],
            close: requestClose,
            closeMany: onCloseMany,
          })
        }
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
          close={{ label: session.title, onClose: requestClose }}
          {...(!iconOnly && {
            badge: <Slot slot="session.badge" props={{ session }} />,
          })}
          onSelect={(event) => props.onClick(event, () => openTab({ sessionId }))}
          onContextMenu={props.onContextMenu}
          inSelection={selectionMenu !== null}
          tabProps={{ "aria-description": selectionMenu === null ? undefined : IN_SELECTION }}
        />
      </ContextMenu>
    </SessionCardTrigger>
  )
}

// One tab of the project's tab bar; the bar's model says whether it is selected and where it stands.
export function BarTab({ tab, reorder }: { tab: ContractTab; reorder?: ReorderItem | undefined }) {
  const { projectPath } = tab
  const bar = useAtomValue(tabsOf(projectPath).value)
  const keys = bar.tabs.map(tabKey)
  const key = tabKey(tab)
  const selectedKey = selectedTabKey(bar)
  const requestClose = useRequestCloseTab()
  const closeWithoutAsking = useCloseWithoutAsking(projectPath)
  const selection = useTabSelection(projectPath)
  const selectionMenu = useSelectionMenu(projectPath, selection.keys, "bar")
  const inSelection = selection.keys.includes(key)
  const props: TabItemProps = {
    selected: key === selectedKey,
    focusable: key === (selectedKey ?? keys[0]),
    iconOnly: groupOfKey(bar.groups, key)?.folded === true,
    reorder,
    requestClose: () => void requestClose(tab),
    onCloseMany: (scope) =>
      void closeWithoutAsking(closeScopeOf(bar.tabs, scope, keys.indexOf(key))),
    selectionMenu: inSelection ? selectionMenu : null,
    onClick: (event, open) => {
      if (!selection.click(key, event, keys)) open()
    },
    onContextMenu: () => {
      if (!inSelection) selection.end()
    },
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

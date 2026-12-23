import {
  HistoryButtons,
  IconButton,
  Slot,
  Tab,
  TabGroup,
  TabList,
  keyOfTab,
  tabSegments,
  useRunCommand,
  useTabGroups,
  useTabs,
  useTabsReorder,
  type Tab as OpenTab,
} from "@ivin/plugin-api/ui"

export function TabBarBody() {
  const tabs = useTabs()
  const segments = tabSegments(tabs, useTabGroups())
  const runCommand = useRunCommand()
  const reorder = useTabsReorder({ axis: "x", tabs, foldedTabs: true })
  const drawTab = (tab: OpenTab) => <Tab key={keyOfTab(tab)} tab={tab} reorder={reorder.tab(tab)} />
  return (
    <>
      <HistoryButtons />
      <div className="tabs">
        <TabList className="list" aria-label="Open tabs">
          {segments.map((segment) =>
            "tab" in segment ? (
              drawTab(segment.tab)
            ) : (
              <TabGroup
                key={segment.group.id}
                group={segment.group}
                look="bar"
                reorder={reorder.group(segment.group)}
              >
                {segment.tabs.map(drawTab)}
              </TabGroup>
            ),
          )}
        </TabList>
        <IconButton
          icon="plus"
          label="New session"
          tooltip="New session"
          size="sm"
          onClick={() => runCommand("tab.new")}
        />
        <Slot slot="default-tab-bar.end" props={{}} />
      </div>
    </>
  )
}

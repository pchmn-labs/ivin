import {
  HistoryButtons,
  IconButton,
  Slot,
  Tab,
  TabList,
  useDragReorder,
  useMoveTab,
  useRunCommand,
  useTabs,
  type Tab as OpenTab,
} from "@ivin/plugin-api/ui"

const keyOf = (tab: OpenTab) =>
  "sessionId" in tab ? tab.sessionId : `${tab.view}\n${JSON.stringify(tab.params)}`

export function TabBarBody() {
  const tabs = useTabs()
  const keys = tabs.map(keyOf)
  const moveTab = useMoveTab()
  const runCommand = useRunCommand()
  const drag = useDragReorder({
    axis: "x",
    keys,
    onMove: (moved, target, placement) => {
      const from = tabs[keys.indexOf(moved)]
      const to = tabs[keys.indexOf(target)]
      if (from !== undefined && to !== undefined) moveTab(from, to, placement)
    },
  })
  return (
    <>
      <HistoryButtons />
      <div className="tabs">
        <TabList className="list" aria-label="Open tabs">
          {tabs.map((tab, index) => (
            <Tab key={keys[index]} tab={tab} reorder={drag.item(keys[index]!)} />
          ))}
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

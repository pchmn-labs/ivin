import { ContextMenu, IconButton, Tooltip } from "@ivin/kit";
import { useEffect, useRef } from "react";
import {
  HistoryButtons,
  SessionCardTrigger,
  SessionMark,
  Slot,
  TabList,
  useCloseTab,
  useOpenTab,
  useRunCommand,
  useSelectedSessionId,
  useSessionActions,
  useSessions,
  useTabs,
  type ReorderItem,
  type Session,
  type Tab as OpenTab,
} from "@ivin/plugin-api/ui";
import { Tab } from "../src/core/components/tab/tab.tsx";
import {
  NameField,
  hueStyle,
  useGroupMenu,
  useRenaming,
  useTabGroupItems,
} from "./group-parts.tsx";
import { fold, joinNext, putIn, segmentsOf, useGroups, type Group } from "./groups.ts";
import type { Look } from "./look.ts";
import { headKey, useGroupDrag } from "./use-group-drag.ts";

type SessionTab = Extract<OpenTab, { sessionId: string }>;
const isSessionTab = (tab: OpenTab): tab is SessionTab => "sessionId" in tab;
const keyOf = (tab: SessionTab) => tab.sessionId;

function GroupName({ group, item }: { group: Group; item: ReorderItem }) {
  const { items, dialog } = useGroupMenu(group, "bar");
  const renaming = useRenaming(group, "bar");
  return (
    <>
      <ContextMenu items={items}>
        <span
          className="pg-name"
          ref={item.ref}
          data-reorder-item=""
          data-folded={group.folded || undefined}
        >
          {renaming ? (
            <NameField group={group} />
          ) : (
            <Tooltip content={group.name}>
              <button
                type="button"
                className="pg-name__button"
                aria-expanded={!group.folded}
                onClick={() => fold(group.id, !group.folded)}
              >
                <span className="pg-name__text">{group.name}</span>
              </button>
            </Tooltip>
          )}
        </span>
      </ContextMenu>
      {dialog}
    </>
  );
}

function SessionTabItem({
  tab,
  session,
  selected,
  small,
  item,
}: {
  tab: SessionTab;
  session: Session;
  selected: boolean;
  small: boolean;
  item: ReorderItem;
}) {
  const openTab = useOpenTab();
  const closeTab = useCloseTab();
  const actions = useSessionActions(session);
  const groupItems = useTabGroupItems(session.id, "bar");
  const close = () => closeTab(tab);
  return (
    <SessionCardTrigger session={session} place="tab">
      <ContextMenu
        items={[
          ...actions.items,
          "separator",
          ...groupItems,
          "separator",
          { label: "Close tab", onSelect: close },
        ]}
      >
        <Tab
          {...item}
          {...(small && { className: "pg-small-tab" })}
          look="bar"
          selected={selected}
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
          badge={small ? undefined : <Slot slot="session.badge" props={{ session }} />}
          {...(!small && { close: { label: session.title, onClose: close } })}
          onSelect={() => openTab(session.id)}
        />
      </ContextMenu>
    </SessionCardTrigger>
  );
}

export function GroupedTabBar({ look }: { look: Look }) {
  const allTabs = useTabs();
  const tabs = allTabs.filter(isSessionTab);
  const sessions = useSessions();
  const selectedId = useSelectedSessionId();
  const state = useGroups();
  const runCommand = useRunCommand();
  const segments = segmentsOf(tabs, keyOf, state.groups);
  const drag = useGroupDrag({
    axis: "x",
    segments,
    keyOf,
    tabs: allTabs,
    tabKeyOf: (tab) => (isSessionTab(tab) ? tab.sessionId : ""),
    shows: () => true,
  });

  const known = useRef<ReadonlySet<string> | null>(null);
  const keys = tabs.map(keyOf).join("\n");
  useEffect(() => {
    const now = keys.split("\n").filter((key) => key !== "");
    const added = now.find((key) => known.current !== null && !known.current.has(key));
    known.current = new Set(now);
    if (added === undefined || state.joinNext === null) return;
    putIn(added, state.joinNext);
    joinNext(null);
  }, [keys, state.joinNext]);

  const drawTab = (tab: SessionTab, small: boolean) => {
    const session = sessions.find(({ id }) => id === tab.sessionId);
    return session === undefined ? null : (
      <SessionTabItem
        key={tab.sessionId}
        tab={tab}
        session={session}
        selected={tab.sessionId === selectedId}
        small={small}
        item={drag.item(tab.sessionId)}
      />
    );
  };
  return (
    <>
      <HistoryButtons />
      <div className="pg-bar" data-variant={look}>
        <TabList className="pg-bar__list" aria-label="Open tabs">
          {segments.map((segment) =>
            segment.kind === "tab" ? (
              drawTab(segment.item, false)
            ) : (
              <div
                key={segment.group.id}
                className="pg-group"
                role="presentation"
                style={hueStyle(segment.group)}
                data-folded={segment.group.folded || undefined}
              >
                <GroupName
                  group={segment.group}
                  item={drag.item(headKey(segment.group.id))}
                />
                {segment.items.map((tab) => drawTab(tab, segment.group.folded))}
              </div>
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
      </div>
    </>
  );
}

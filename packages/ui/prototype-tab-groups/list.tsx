import { ContextMenu, Icon, IconButton, ListRow, ListSection, Menu, Tooltip } from "@ivin/kit";
import {
  SessionCardTrigger,
  SessionMark,
  Slot,
  Stack,
  useKeyHint,
  useOpenTab,
  useProjects,
  useRunCommand,
  useSelectedSessionId,
  useSessionActions,
  useSessions,
  useTabs,
  type MenuItem,
  type ReorderItem,
  type Session,
} from "@ivin/plugin-api/ui";
import {
  NameField,
  hueStyle,
  useGroupMenu,
  useRenaming,
  useTabGroupItems,
} from "./group-parts.tsx";
import { fold, segmentsOf, useGroups, type Group } from "./groups.ts";
import type { Look } from "./look.ts";
import { headKey, useGroupDrag } from "./use-group-drag.ts";

const keyOf = (session: Session) => session.id;

const markOf = (session: Session) => (
  <SessionMark
    status={session.status}
    waitingFor={session.waitingFor}
    harness={session.harness}
    projectPath={session.projectPath}
    sessionId={session.id}
    unseen={session.unseen}
    tasks={session.backgroundTasks}
  />
);

function Row({
  session,
  selected,
  item,
}: {
  session: Session;
  selected: boolean;
  item: ReorderItem;
}) {
  const openTab = useOpenTab();
  const actions = useSessionActions(session);
  const menu: ReadonlyArray<MenuItem> = [
    ...actions.items,
    "separator",
    ...useTabGroupItems(session.id, "list"),
  ];
  return (
    <Stack as="li" reorder={item}>
      <SessionCardTrigger session={session} place="row">
        <ListRow
          selected={selected}
          attention={session.status === "waiting"}
          aria-current={selected}
          onSelect={() => openTab(session.id)}
          leading={markOf(session)}
          title={session.title}
          subtitleMeta={<Slot slot="session.badge" props={{ session }} />}
          actions={
            <Menu
              align="end"
              trigger={<IconButton icon="ellipsis" label="Session actions" size="sm" />}
              items={menu}
            />
          }
          contextMenu={menu}
        />
      </SessionCardTrigger>
    </Stack>
  );
}

function Heading({
  group,
  sessions,
  selected,
  item,
}: {
  group: Group;
  sessions: ReadonlyArray<Session>;
  selected: boolean;
  item: ReorderItem;
}) {
  const { items, dialog } = useGroupMenu(group, "list");
  const renaming = useRenaming(group, "list");
  return (
    <>
      <ContextMenu items={items}>
        <div
          className="pg-heading"
          ref={item.ref}
          data-reorder-item=""
          data-selected={(selected && group.folded) || undefined}
        >
          {renaming ? (
            <NameField group={group} />
          ) : (
            <Tooltip content={group.name} side="right">
              <button
                type="button"
                className="pg-heading__button"
                aria-expanded={!group.folded}
                onClick={() => fold(group.id, !group.folded)}
              >
                <span className="pg-caret" aria-hidden>
                  <Icon name="chevron-right" size={12} />
                </span>
                <span className="pg-heading__name">
                  <span className="pg-heading__text">{group.name}</span>
                </span>
                {group.folded ? (
                  <span className="pg-heading__marks">
                    {sessions.slice(0, 4).map((session) => (
                      <span key={session.id}>{markOf(session)}</span>
                    ))}
                    {sessions.length > 4 && (
                      <span className="pg-total">+{sessions.length - 4}</span>
                    )}
                  </span>
                ) : (
                  <span className="pg-total">{group.keys.length}</span>
                )}
              </button>
            </Tooltip>
          )}
          <span className="pg-heading__actions">
            <Menu
              align="end"
              trigger={<IconButton icon="ellipsis" label="Group actions" size="sm" />}
              items={items}
            />
          </span>
        </div>
      </ContextMenu>
      {dialog}
    </>
  );
}

export function GroupedSessions({ look }: { look: Look }) {
  const { selectedPath } = useProjects();
  const sessions = useSessions();
  const tabs = useTabs();
  const { groups } = useGroups();
  const selectedId = useSelectedSessionId();
  const runCommand = useRunCommand();
  const goToHint = useKeyHint("Go to session", "session.goTo");
  const open = tabs.flatMap((tab) => {
    const id = "sessionId" in tab ? tab.sessionId : null;
    return sessions.filter((each) => each.id === id && each.projectPath === selectedPath);
  });
  const segments = segmentsOf(open, keyOf, groups);
  const drag = useGroupDrag({
    axis: "y",
    segments,
    keyOf,
    tabs,
    tabKeyOf: (tab) => ("sessionId" in tab ? tab.sessionId : ""),
    shows: ({ group }) => !group.folded,
  });
  const row = (session: Session) => (
    <Row
      key={session.id}
      session={session}
      selected={session.id === selectedId}
      item={drag.item(session.id)}
    />
  );
  return (
    <nav aria-label="Sessions" className="pg-sessions" data-variant={look}>
      <ListSection
        label="Sessions"
        count={open.length}
        actions={
          <IconButton
            icon="search"
            label="Go to session"
            tooltip={goToHint}
            size="sm"
            onClick={() => runCommand("session.goTo")}
          />
        }
      >
        {segments.map((segment) =>
          segment.kind === "tab" ? (
            row(segment.item)
          ) : (
            <li
              key={segment.group.id}
              className="pg-list-group"
              style={hueStyle(segment.group)}
              data-folded={segment.group.folded || undefined}
            >
              <Heading
                group={segment.group}
                sessions={segment.items}
                selected={segment.group.keys.includes(selectedId ?? "")}
                item={drag.item(headKey(segment.group.id))}
              />
              {!segment.group.folded && (
                <ul className="pg-list-group__rows">{segment.items.map(row)}</ul>
              )}
            </li>
          ),
        )}
      </ListSection>
      <Slot slot="sidebar.section" props={{}} />
    </nav>
  );
}

import { useAtomSet } from "@effect/atom-react";
import { Button, Dialog } from "@ivin/kit";
import { useState, type CSSProperties } from "react";
import type { CoreMenuItem } from "@ivin/kit";
import { useProjects, useRunCommand, useSessions, type MenuItem } from "@ivin/plugin-api/ui";
import { ConfirmationLists } from "../src/modules/session/ui/confirmation-lists.tsx";
import { closeTabAtom } from "../src/modules/tab/atoms/close-tab.ts";
import {
  COLORS,
  createGroup,
  endRename,
  fold,
  groupOf,
  joinNext,
  putIn,
  recolor,
  startRename,
  ungroup,
  useGroups,
  type Group,
  type Place,
} from "./groups.ts";

export const hueStyle = (group: Group) =>
  ({
    "--pg-hue": `var(--iv-project-hue-${group.hue})`,
    "--pg-hue-contrast": `var(--iv-project-hue-${group.hue}-contrast)`,
  }) as CSSProperties;

export function NameField({ group }: { group: Group }) {
  const [draft, setDraft] = useState(group.name);
  return (
    <input
      className="pg-field"
      aria-label="Group name"
      autoFocus
      value={draft}
      size={Math.min(24, Math.max(8, draft.length))}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => endRename(group.id, draft)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") endRename(group.id, draft);
        if (event.key === "Escape") endRename(group.id, null);
      }}
    />
  );
}

export const useRenaming = (group: Group, place: Place) => {
  const { renaming } = useGroups();
  return renaming?.id === group.id && renaming.place === place;
};

export function useGroupMenu(group: Group, place: Place) {
  const runCommand = useRunCommand();
  const { selectedPath } = useProjects();
  const sessions = useSessions().filter((session) => group.keys.includes(session.id));
  const closeTab = useAtomSet(closeTabAtom);
  const [asking, setAsking] = useState(false);
  const stopped = sessions.filter(({ status }) => status === "working" || status === "waiting");
  const closeAll = () => {
    setAsking(false);
    for (const { id } of sessions)
      closeTab({ projectPath: selectedPath ?? "", sessionId: id, discardEdits: true });
  };
  const items: ReadonlyArray<CoreMenuItem> = [
    {
      label: "New session in group",
      onSelect: () => {
        fold(group.id, false);
        joinNext(group.id);
        runCommand("tab.new");
      },
    },
    { label: "Rename", onSelect: () => startRename(group.id, place) },
    "separator",
    { heading: "Color" },
    ...COLORS.map(({ name, hue }) => ({
      label: name,
      leading: (
        <span className="pg-swatch" aria-hidden>
          <span className="pg-dot" style={{ background: `var(--iv-project-hue-${hue})` }} />
        </span>
      ),
      checked: group.hue === hue,
      onSelect: () => recolor(group.id, hue),
    })),
    "separator",
    { label: "Ungroup", onSelect: () => ungroup(group.id) },
    {
      label: "Close group",
      onSelect: () => (stopped.length > 0 ? setAsking(true) : closeAll()),
    },
  ];
  const dialog = (
    <Dialog
      open={asking}
      onOpenChange={setAsking}
      title={`Close “${group.name}” and stop ${stopped.length === 1 ? "its agent" : `${stopped.length} agents`}?`}
      description={`Its ${sessions.length === 1 ? "session stays" : `${sessions.length} sessions stay`} under Closed sessions.`}
      actions={
        <>
          <Button variant="secondary" onClick={() => setAsking(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={closeAll}>
            Stop and close
          </Button>
        </>
      }
    >
      <ConfirmationLists
        lists={[
          {
            label:
              stopped.length === 1
                ? "The agent of this session is still running and stops:"
                : "The agents of these sessions are still running and stop:",
            items: stopped.map(({ title }) => title),
            files: false,
          },
        ]}
      />
    </Dialog>
  );
  return { items, dialog };
}

export const useTabGroupItems = (key: string, place: Place): ReadonlyArray<MenuItem> => {
  const { groups } = useGroups();
  const current = groupOf(key);
  const others = groups.filter((group) => group !== current);
  return [
    { label: "New group with this tab", onSelect: () => createGroup(key, place) },
    ...(current === undefined
      ? []
      : [{ label: "Remove from group", onSelect: () => putIn(key, null) }]),
    ...(others.length === 0
      ? []
      : [
          { heading: "Move to group" },
          ...others.map(({ id, name }) => ({ label: name, onSelect: () => putIn(key, id) })),
        ]),
  ];
};

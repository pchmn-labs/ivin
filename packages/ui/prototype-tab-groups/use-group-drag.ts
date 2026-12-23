import { useDragReorder, useMoveTab, type Tab } from "@ivin/plugin-api/ui";
import { groupOf, putIn, type Segment } from "./groups.ts";

export const headKey = (id: string) => `group ${id}`;

// One flat list of group names and shown tabs: where a tab lands says which group it joins or leaves.
export const useGroupDrag = <T>({
  axis,
  segments,
  keyOf,
  tabs,
  tabKeyOf,
  shows,
}: {
  axis: "x" | "y";
  segments: ReadonlyArray<Segment<T>>;
  keyOf: (item: T) => string;
  tabs: ReadonlyArray<Tab>;
  tabKeyOf: (tab: Tab) => string;
  shows: (segment: Extract<Segment<T>, { kind: "group" }>) => boolean;
}) => {
  const moveTab = useMoveTab();
  const keys = segments.flatMap((segment) =>
    segment.kind === "tab"
      ? [keyOf(segment.item)]
      : [headKey(segment.group.id), ...(shows(segment) ? segment.items.map(keyOf) : [])],
  );
  const tabAt = (key: string | undefined) => tabs.find((tab) => tabKeyOf(tab) === key);
  return useDragReorder({
    axis,
    keys,
    onMove: (moved, target, placement) => {
      const from = tabAt(moved);
      const head = segments.find(
        (segment) => segment.kind === "group" && headKey(segment.group.id) === target,
      );
      if (head?.kind === "group") {
        const members = head.items.map(keyOf).filter((key) => key !== moved);
        const inside = placement === "after" && shows(head);
        const to = tabAt(placement === "after" && !inside ? members.at(-1) : members[0]);
        putIn(moved, inside ? head.group.id : null);
        if (from && to) moveTab(from, to, placement === "after" && !inside ? "after" : "before");
        return;
      }
      const to = tabAt(target);
      putIn(moved, groupOf(target)?.id ?? null);
      if (from && to) moveTab(from, to, placement);
    },
  });
};

import { useSyncExternalStore } from "react";

// The project hues, without the yellow one, too close to the amber that asks for the user.
export const COLORS = [
  { name: "Blue", hue: 1 },
  { name: "Purple", hue: 3 },
  { name: "Teal", hue: 5 },
  { name: "Green", hue: 0 },
  { name: "Brown", hue: 4 },
] as const;
export type Hue = (typeof COLORS)[number]["hue"];

export interface Group {
  readonly id: string;
  readonly name: string;
  readonly folded: boolean;
  readonly hue: Hue;
  readonly keys: ReadonlyArray<string>;
}
interface State {
  readonly groups: ReadonlyArray<Group>;
  // The group whose name is being typed, and where.
  readonly renaming: { readonly id: string; readonly place: Place } | null;
  // The next session that opens joins it.
  readonly joinNext: string | null;
}
export type Place = "bar" | "list";

let seeded: ReadonlyArray<Group> = [];
let state: State = { groups: [], renaming: null, joinNext: null };
let nextId = 0;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
const change = (id: string, next: Partial<Group>) =>
  set({ groups: state.groups.map((group) => (group.id === id ? { ...group, ...next } : group)) });

export const seedGroups = (
  groups: ReadonlyArray<Omit<Group, "id" | "folded" | "hue"> & { readonly folded?: boolean }>,
) => {
  seeded = groups.map((group, index) => ({
    folded: false,
    ...group,
    id: `g${index}`,
    hue: COLORS[index % COLORS.length]!.hue,
  }));
  resetGroups();
};
export const resetGroups = () => set({ groups: seeded, renaming: null, joinNext: null });

export const useGroups = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => state,
  );

export const groupOf = (key: string) => state.groups.find((group) => group.keys.includes(key));
export const fold = (id: string, folded: boolean) => change(id, { folded });
export const recolor = (id: string, hue: Hue) => change(id, { hue });
export const ungroup = (id: string) => set({ groups: state.groups.filter((g) => g.id !== id) });
export const startRename = (id: string, place: Place) => set({ renaming: { id, place } });
export const endRename = (id: string, name: string | null) => {
  if (name !== null && name.trim() !== "") change(id, { name: name.trim() });
  set({ renaming: null });
};
export const joinNext = (id: string | null) => set({ joinNext: id });

// With no group, the tab leaves the one it is in. A group with no tab left goes.
export const putIn = (key: string, id: string | null) => {
  if (groupOf(key)?.id === (id ?? undefined)) return;
  set({
    groups: state.groups
      .map((group) => {
        const rest = group.keys.filter((other) => other !== key);
        return { ...group, keys: group.id === id ? [...rest, key] : rest };
      })
      .filter((group) => group.keys.length > 0),
  });
};
export const createGroup = (key: string, place: Place) => {
  const id = `new${nextId++}`;
  putIn(key, null);
  const free = COLORS.find(({ hue }) => state.groups.every((group) => group.hue !== hue));
  const { hue } = free ?? COLORS[state.groups.length % COLORS.length]!;
  set({
    groups: [...state.groups, { id, name: "New group", folded: false, hue, keys: [key] }],
    renaming: { id, place },
  });
};

export type Segment<T> =
  | { readonly kind: "tab"; readonly item: T }
  | { readonly kind: "group"; readonly group: Group; readonly items: ReadonlyArray<T> };

// A group stands where its first tab does.
export const segmentsOf = <T>(
  items: ReadonlyArray<T>,
  keyOf: (item: T) => string,
  groups: ReadonlyArray<Group>,
): ReadonlyArray<Segment<T>> => {
  const done = new Set<string>();
  return items.flatMap((item): ReadonlyArray<Segment<T>> => {
    const group = groups.find(({ keys }) => keys.includes(keyOf(item)));
    if (group === undefined) return [{ kind: "tab", item }];
    if (done.has(group.id)) return [];
    done.add(group.id);
    return [
      { kind: "group", group, items: items.filter((each) => group.keys.includes(keyOf(each))) },
    ];
  });
};

import { useEffect, useRef, useState } from "react";
import { inUse, verdictOf, WORKTREES, type Worktree } from "../src/prototype/model.ts";

export type Origin = "fetching" | "fresh" | "failed";

export interface Kept {
  readonly short: string;
  readonly full: string;
}

const shownCase = new URLSearchParams(location.search).get("case") ?? "ready";
const offline = shownCase.endsWith("offline");
const FETCH_MS = 1_800;

const patch = (list: readonly Worktree[], id: string, change: Partial<Worktree>) =>
  list.map((w) => (w.id === id ? { ...w, ...change } : w));

const MANY = Array.from({ length: 5 }, (_, copy) =>
  WORKTREES.map((w) => ({ ...w, id: `${w.id}-${copy}`, folder: `${w.folder}-${copy}` })),
)
  .flat()
  .slice(0, 60);

// The deletion that ran before the "kept" cases show: three of the checked worktrees stayed.
const KEPT: ReadonlyArray<readonly [string, Kept]> = [
  [
    "w8",
    {
      short: "Kept: 3 more uncommitted files",
      full: "3 files changed after this list was read. Deleting it now loses 45 uncommitted files.",
    },
  ],
  [
    "w10",
    {
      short: "Not deleted: the worktree is locked",
      full: "Git refused to delete it because it is locked. Run git worktree unlock, then delete it again.",
    },
  ],
  [
    "w5",
    { short: "Kept: its session has a tab again", full: "Its session's tab was opened again." },
  ],
];
const afterDeletion = () =>
  patch(
    patch(
      WORKTREES.filter((w) => !["w3", "w4", "w6"].includes(w.id)),
      "w8",
      { uncommitted: 45 },
    ),
    "w5",
    { session: { title: "Why does the Changes count lag?", tab: true, status: "idle" } },
  );

// What a fetch of origin brings: #22 was merged since.
const merged = (list: readonly Worktree[]) =>
  list.map((w) =>
    w.pull?.number === 22 ? { ...w, pull: { ...w.pull, state: "merged" as const } } : w,
  );

const startsKept = shownCase.startsWith("kept");
const startList = () => (startsKept ? afterDeletion() : shownCase === "many" ? MANY : WORKTREES);
const startChecked = () =>
  new Set(
    startsKept
      ? ["w8", "w10"]
      : startList()
          .filter((w) => verdictOf(w) === "canGo")
          .map((w) => w.id),
  );

export function useDialog() {
  const [open, setOpen] = useState(true);
  const [list, setList] = useState<readonly Worktree[]>(startList);
  const [checked, setChecked] = useState<ReadonlySet<string>>(startChecked);
  const [kept, setKept] = useState<ReadonlyMap<string, Kept>>(
    () => new Map(startsKept ? KEPT : []),
  );
  const [origin, setOrigin] = useState<Origin>(
    shownCase === "fetching" ? "fetching" : offline ? "failed" : "fresh",
  );
  const [age, setAge] = useState("2 min ago");
  const [deleting, setDeleting] = useState(false);
  const [shown, setShown] = useState(
    () =>
      (startsKept ? list.find((w) => w.id === "w8") : list.find((w) => verdictOf(w) === "decide"))
        ?.id,
  );
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const after = (ms: number, run: () => void) => void timers.current.push(setTimeout(run, ms));

  const finishFetch = () => {
    if (offline) return setOrigin("failed");
    setOrigin("fresh");
    setAge("just now");
    setList(merged);
  };
  const refresh = () => {
    if (origin === "fetching") return;
    setOrigin("fetching");
    after(FETCH_MS, finishFetch);
  };
  useEffect(() => {
    // Long enough to look at.
    if (shownCase === "fetching") after(8_000, finishFetch);
    return () => timers.current.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosen = list.filter((w) => checked.has(w.id) && !inUse(w));
  const remove = () => {
    setDeleting(true);
    after(900, () => {
      setDeleting(false);
      const ids = new Set(chosen.map((w) => w.id));
      // Git keeps refusing the locked worktree.
      const refused = KEPT.filter(([id]) => id === "w10" && ids.has(id));
      setList((all) => all.filter((w) => !ids.has(w.id) || refused.some(([id]) => id === w.id)));
      setKept(new Map(refused));
      setChecked(new Set(refused.map(([id]) => id)));
      if (refused.length === 0) setOpen(false);
      else setShown("w10");
    });
  };

  return {
    open,
    close: () => setOpen(false),
    list,
    checked,
    chosen,
    kept,
    origin,
    age,
    deleting,
    detail: list.find((w) => w.id === shown) ?? list[0],
    show: setShown,
    refresh,
    remove,
    toggle: (id: string) =>
      setChecked((all) => {
        const next = new Set(all);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
  };
}

export type DialogModel = ReturnType<typeof useDialog>;

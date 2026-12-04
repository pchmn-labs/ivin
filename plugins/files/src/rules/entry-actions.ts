import {
  entryNameProblem,
  pasteName,
  type EntryKind,
  type FolderEntry,
  type TreeRow,
} from "@ivin/plugin-api/ui"
import { nameOf, parentOf } from "./paths.ts"
import { childPath } from "./tree-rows.ts"

// The row of a file or folder being created, before it has a name.
export const DRAFT_ROW_ID = "\0new"

export type NameEdit =
  | { readonly kind: "rename"; readonly path: string; readonly entry: EntryKind }
  | { readonly kind: "create"; readonly folder: string; readonly entry: EntryKind }

export interface EntryClipboard {
  // The tree the paths were taken from, as `treeKey` names it.
  readonly from: string
  readonly paths: ReadonlyArray<string>
  readonly cut: boolean
}

// The folder a new or pasted entry goes in: the row itself when it is a folder, else its folder.
export const folderFor = (rows: ReadonlyArray<TreeRow>, id: string | undefined): string => {
  if (id === undefined) return ""
  const row = rows.find((r) => r.id === id)
  return row !== undefined && row.expanded !== null ? id : parentOf(id)
}

// The folder's rows with the draft row first among its children.
export const withDraftRow = (
  rows: ReadonlyArray<TreeRow>,
  folder: string,
  entry: EntryKind,
): ReadonlyArray<TreeRow> => {
  const at = folder === "" ? -1 : rows.findIndex((r) => r.id === folder)
  const depth = folder === "" ? 0 : (rows[at]?.depth ?? -1) + 1
  const draft: TreeRow = {
    id: DRAFT_ROW_ID,
    name: "",
    depth,
    expanded: entry === "folder" ? false : null,
  }
  return [...rows.slice(0, at + 1), draft, ...rows.slice(at + 1)]
}

// What the name field shows under the tree when the name cannot be used, else null.
export const nameProblem = (
  name: string,
  folder: string,
  siblings: ReadonlyArray<FolderEntry>,
  own: string | null,
): string | null => {
  const problem = entryNameProblem(name)
  if (problem === "empty") return "A name is required."
  if (problem === "separator") return "A name cannot hold “/” or “\\”."
  if (name !== own && siblings.some((entry) => entry.name === name))
    return `“${name}” already exists in ${folder === "" ? "the working folder" : `“${nameOf(folder)}”`}.`
  return null
}

// Selects the name without its extension, as a rename usually keeps it.
export const renameSelection = (name: string, entry: EntryKind): readonly [number, number] => {
  const dot = name.lastIndexOf(".")
  return [0, entry === "file" && dot > 0 ? dot : name.length]
}

// A folder's path stands for what it holds, so a path inside another one is left out.
export const outermost = (paths: ReadonlyArray<string>): ReadonlyArray<string> =>
  paths.filter((path) => !paths.some((other) => other !== path && path.startsWith(`${other}/`)))

export const pathsText = (paths: ReadonlyArray<string>, workingFolder: string | null): string =>
  paths
    .map((path) =>
      workingFolder === null ? path : childPath(workingFolder.replace(/\/$/, ""), path),
    )
    .join("\n")

// Where each entry goes in `folder`: its own name, or a copy name when the folder holds it already.
// A cut entry pasted into its own folder stays where it is, so it is left out.
export const pasteTargets = (
  clipboard: EntryClipboard,
  folder: string,
  siblings: ReadonlyArray<FolderEntry>,
  kindOf: (path: string) => EntryKind,
): ReadonlyArray<{ readonly from: string; readonly to: string }> => {
  const taken = new Set(siblings.map((entry) => entry.name))
  const targets: Array<{ from: string; to: string }> = []
  for (const from of outermost(clipboard.paths)) {
    if (clipboard.cut && parentOf(from) === folder) continue
    const name = pasteName(nameOf(from), kindOf(from), taken)
    taken.add(name)
    targets.push({ from, to: childPath(folder, name) })
  }
  return targets
}

// A folder pasted into itself or a folder it holds.
export const pastesIntoItself = (paths: ReadonlyArray<string>, folder: string): boolean =>
  paths.some((path) => folder === path || folder.startsWith(`${path}/`))

// Where `path` is once `from` moves to `to`, when it is `from` or inside it; else null.
export const movedPath = (path: string, from: string, to: string): string | null => {
  if (path === from) return to
  return path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : null
}

// The row the focus goes to once `gone` leave: the first one after them, else the last before.
export const nextRowAfter = (
  rows: ReadonlyArray<TreeRow>,
  gone: ReadonlyArray<string>,
): string | null => {
  const isGone = (id: string) => gone.some((path) => movedPath(id, path, path) !== null)
  const last = rows.findLastIndex((row) => isGone(row.id))
  if (last === -1) return null
  const after = rows.slice(last + 1).find((row) => !isGone(row.id))
  return (after ?? rows.slice(0, last).findLast((row) => !isGone(row.id)))?.id ?? null
}

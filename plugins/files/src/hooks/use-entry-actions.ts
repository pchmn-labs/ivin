import { useEffect, useState } from "react"
import {
  entryNameProblem,
  freeCopyName,
  useCommandHandler,
  useCopyEntry,
  useCreateEntry,
  useMoveEntry,
  useOpenTerminal,
  useOpenView,
  useRevealEntry,
  useTrashEntry,
  type ActionFailure,
  type EntryKind,
  type FolderEntry,
  type MenuItem,
  type Session,
  type TreeEdit,
  type TreeRow,
} from "@ivin/plugin-api/ui"
import {
  DRAFT_ROW_ID,
  folderFor,
  nameProblem,
  movedPath,
  nextRowAfter,
  outermost,
  pasteTargets,
  pastesIntoItself,
  pathsText,
  renameSelection,
  withDraftRow,
  type NameEdit,
} from "../rules/entry-actions.ts"
import { nameOf, parentOf } from "../rules/paths.ts"
import { treeKey, type PluginState } from "../rules/plugin-state.ts"
import { childPath } from "../rules/tree-rows.ts"

export interface Failure extends ActionFailure {
  readonly retry?: () => void
}

// The Files tree's right-click menu, its commands and the name field, for one session's tree.
export function useEntryActions({
  session,
  folder: shown,
  rows,
  siblingsOf,
  openFolder,
  openFile,
  fileOnScreen,
  state,
}: {
  session: Session
  // Undefined for the session's working folder.
  folder: string | undefined
  rows: ReadonlyArray<TreeRow>
  siblingsOf: (folder: string) => ReadonlyArray<FolderEntry>
  openFolder: (path: string) => void
  openFile: (path: string) => Promise<void>
  fileOnScreen: string | null
  state: PluginState
}) {
  const createEntry = useCreateEntry()
  const moveEntry = useMoveEntry()
  const copyEntry = useCopyEntry()
  const trashEntry = useTrashEntry()
  const revealEntry = useRevealEntry()
  const openTerminal = useOpenTerminal()
  const openView = useOpenView()

  const [selected, setSelected] = useState<ReadonlyArray<string>>([])
  const [focused, setFocused] = useState(false)
  const [editing, setEditing] = useState<NameEdit | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [revealId, setRevealId] = useState<string | null>(null)
  const [trashing, setTrashing] = useState<ReadonlyArray<string> | null>(null)
  // The file opened next takes over what the tree reveals.
  useEffect(() => setRevealId(null), [fileOnScreen])

  const kindOf = (path: string): EntryKind =>
    rows.find((row) => row.id === path)?.expanded === null ? "file" : "folder"

  // Runs an action, and shows its failure under the tree with a Retry that runs it again.
  const run = async (action: () => Promise<ActionFailure | undefined>): Promise<boolean> => {
    setFailure(null)
    const failed = await action()
    if (failed === undefined) return true
    setFailure({ ...failed, retry: () => void run(action) })
    return false
  }

  const startCreate = (folder: string, entry: EntryKind) => {
    if (folder !== "") openFolder(folder)
    setProblem(null)
    setFailure(null)
    setEditing({ kind: "create", folder, entry })
  }
  const startRename = (path: string) => {
    setProblem(null)
    setFailure(null)
    setEditing({ kind: "rename", path, entry: kindOf(path) })
  }

  const folderOfEdit = (edit: NameEdit) =>
    edit.kind === "create" ? edit.folder : parentOf(edit.path)
  const ownName = (edit: NameEdit) => (edit.kind === "rename" ? nameOf(edit.path) : null)
  const problemOf = (edit: NameEdit, name: string) =>
    nameProblem(name, folderOfEdit(edit), siblingsOf(folderOfEdit(edit)), ownName(edit))

  const submit = async (edit: NameEdit, name: string, by: "enter" | "blur") => {
    if (name === ownName(edit)) return setEditing(null)
    const found = problemOf(edit, name)
    if (found !== null) {
      // Leaving the field with a name that cannot be used gives up, as Escape does.
      if (by === "blur") {
        setEditing(null)
        return setProblem(null)
      }
      return setProblem(found)
    }
    setEditing(null)
    setProblem(null)
    const path = childPath(folderOfEdit(edit), name)
    const done = await run(() =>
      edit.kind === "create"
        ? createEntry(session.id, path, edit.entry, shown)
        : moveEntry(session.id, edit.path, path, shown),
    )
    if (!done) return
    setRevealId(path)
    if (edit.kind === "create" && edit.entry === "file") void openFile(path)
    if (edit.kind === "rename") followMove(edit.path, path)
  }

  // The file on screen keeps showing once it, or a folder holding it, moves.
  const followMove = (from: string, to: string) => {
    const moved = fileOnScreen === null ? null : movedPath(fileOnScreen, from, to)
    if (moved !== null) void openFile(moved)
  }

  const edit: TreeEdit | null =
    editing === null
      ? null
      : {
          id: editing.kind === "create" ? DRAFT_ROW_ID : editing.path,
          label:
            editing.kind === "rename"
              ? "New name"
              : editing.entry === "file"
                ? "File name"
                : "Folder name",
          initial: ownName(editing) ?? "",
          ...(editing.kind === "rename" && {
            selection: renameSelection(nameOf(editing.path), editing.entry),
          }),
          invalid: problem !== null,
          onChange: (name) => {
            const found = problemOf(editing, name)
            // An empty name is only refused once submitted: every new name starts empty.
            setProblem(entryNameProblem(name) === "empty" ? null : found)
          },
          onSubmit: (name, by) => void submit(editing, name, by),
          onCancel: () => {
            setEditing(null)
            setProblem(null)
          },
        }

  const shownRows =
    editing?.kind === "create" ? withDraftRow(rows, editing.folder, editing.entry) : rows

  const copyPaths = (paths: ReadonlyArray<string>, absolute: boolean) =>
    void run(() =>
      navigator.clipboard
        .writeText(pathsText(paths, absolute ? (shown ?? session.workingFolder) : null))
        .then(
          () => undefined,
          () => ({
            text: "The path could not be copied to the clipboard. Retry.",
            retryable: true,
          }),
        ),
    )

  const toClipboard = (paths: ReadonlyArray<string>, cut: boolean) => {
    if (paths.length === 0) return
    state.clipboard = { from: treeKey(session, shown), paths: outermost(paths), cut }
  }

  const paste = async (folder: string) => {
    const clipboard = state.clipboard
    if (clipboard === null || clipboard.from !== treeKey(session, shown)) return
    if (pastesIntoItself(clipboard.paths, folder)) {
      setFailure({
        text: "A folder cannot be pasted into itself or a folder it holds.",
        retryable: false,
      })
      return
    }
    if (folder !== "") openFolder(folder)
    let last: string | null = null
    for (const { from, to } of pasteTargets(clipboard, folder, siblingsOf(folder), kindOf)) {
      const done = await run(() =>
        clipboard.cut
          ? moveEntry(session.id, from, to, shown)
          : copyEntry(session.id, from, to, shown),
      )
      if (!done) return
      if (clipboard.cut) followMove(from, to)
      last = to
    }
    // A cut entry moves once; pasting it again would find it gone.
    if (clipboard.cut) state.clipboard = null
    if (last !== null) setRevealId(last)
  }

  const duplicate = async (paths: ReadonlyArray<string>) => {
    let last: string | null = null
    for (const from of outermost(paths)) {
      const folder = parentOf(from)
      const taken = new Set(siblingsOf(folder).map((entry) => entry.name))
      const to = childPath(folder, freeCopyName(nameOf(from), kindOf(from), taken))
      if (!(await run(() => copyEntry(session.id, from, to, shown)))) return
      last = to
    }
    if (last !== null) setRevealId(last)
  }

  const trash = async (paths: ReadonlyArray<string>) => {
    setTrashing(null)
    if (trashEntry === null) return
    const next = nextRowAfter(rows, paths)
    for (const path of outermost(paths))
      if (!(await run(() => trashEntry(session.id, path, shown)))) return
    if (next !== null) setRevealId(next)
  }

  const terminalIn = (folder: string) =>
    void run(async () => {
      const opened = await openTerminal(session.id, folder)
      if ("failure" in opened) return opened.failure
      return openView(session.id, "terminal/shell", { terminalId: opened.terminal.id })
    })

  const menu = (ids: ReadonlyArray<string>): ReadonlyArray<MenuItem> => {
    const folder = folderFor(rows, ids[0])
    const one = ids.length === 1 ? (ids[0] as string) : null
    const canPaste = state.clipboard !== null && state.clipboard.from === treeKey(session, shown)
    const items: Array<MenuItem> = [
      { label: "New File…", onSelect: () => startCreate(folder, "file") },
      { label: "New Folder…", onSelect: () => startCreate(folder, "folder") },
      "separator",
      { label: "Cut", disabled: ids.length === 0, onSelect: () => toClipboard(ids, true) },
      { label: "Copy", disabled: ids.length === 0, onSelect: () => toClipboard(ids, false) },
      { label: "Paste", disabled: !canPaste, onSelect: () => void paste(folder) },
      { label: "Duplicate", disabled: ids.length === 0, onSelect: () => void duplicate(ids) },
      "separator",
      { label: "Copy Path", onSelect: () => copyPaths(ids.length === 0 ? [""] : ids, true) },
      {
        label: "Copy Relative Path",
        disabled: ids.length === 0,
        onSelect: () => copyPaths(ids, false),
      },
      // A terminal opens only in the session's working folder.
      ...(shown === undefined
        ? [
            "separator" as const,
            {
              label: "Open in Terminal",
              disabled: ids.length > 1,
              onSelect: () => terminalIn(folder),
            },
          ]
        : []),
    ]
    if (revealEntry !== null)
      items.push({
        label: revealEntry.label,
        disabled: ids.length > 1,
        onSelect: () => void run(() => revealEntry.reveal(session.id, one ?? "", shown)),
      })
    items.push("separator", {
      label: "Rename…",
      disabled: one === null,
      onSelect: () => one !== null && startRename(one),
    })
    if (trashEntry !== null)
      items.push({
        label: "Delete…",
        danger: true,
        disabled: ids.length === 0,
        onSelect: () => setTrashing(outermost(ids)),
      })
    return items
  }

  const onSelected = (act: (ids: ReadonlyArray<string>) => void) => () => {
    if (editing === null) act(selected)
  }
  const active = focused && editing === null
  useCommandHandler(
    "files.newFile",
    () => startCreate(folderFor(rows, selected[0]), "file"),
    active,
  )
  useCommandHandler(
    "files.newFolder",
    () => startCreate(folderFor(rows, selected[0]), "folder"),
    active,
  )
  useCommandHandler(
    "files.rename",
    onSelected((ids) => ids.length === 1 && startRename(ids[0] as string)),
    active,
  )
  useCommandHandler(
    "files.delete",
    onSelected((ids) => ids.length > 0 && trashEntry !== null && setTrashing(outermost(ids))),
    active,
  )
  useCommandHandler(
    "files.cut",
    onSelected((ids) => toClipboard(ids, true)),
    active,
  )
  useCommandHandler(
    "files.copy",
    onSelected((ids) => toClipboard(ids, false)),
    active,
  )
  useCommandHandler("files.paste", () => void paste(folderFor(rows, selected[0])), active)
  useCommandHandler(
    "files.copyPath",
    onSelected((ids) => ids.length > 0 && copyPaths(ids, true)),
    active,
  )
  useCommandHandler(
    "files.copyRelativePath",
    onSelected((ids) => ids.length > 0 && copyPaths(ids, false)),
    active,
  )

  return {
    rows: shownRows,
    edit,
    menu,
    problem,
    failure,
    dismissFailure: () => setFailure(null),
    revealId,
    onSelectionChange: setSelected,
    onFocusChange: setFocused,
    trashing,
    confirmTrash: () => trashing !== null && void trash(trashing),
    cancelTrash: () => setTrashing(null),
  }
}

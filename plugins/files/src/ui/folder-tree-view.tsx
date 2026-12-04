import { useEffect, useMemo, useRef, useState } from "react"
import {
  ErrorMessage,
  IconButton,
  SearchField,
  Stack,
  useFileOnScreen,
  useFolderChanges,
  useFolderToReveal,
  useGitStatus,
  useKeyHint,
  useListFolder,
  useOpenFile,
  type ActionFailure,
  type Session,
} from "@ivin/plugin-api/ui"
import {
  foldersToReload,
  listedFolders,
  withListing,
  type FolderTree,
} from "../rules/folder-tree.ts"
import { gitMarks } from "../rules/git-marks.ts"
import { ancestorsOf } from "../rules/paths.ts"
import { NOTHING_OPEN, treeKey, type PluginState } from "../rules/plugin-state.ts"
import { treeRows } from "../rules/tree-rows.ts"
import { useEntryActions } from "../hooks/use-entry-actions.ts"
import { FilteredContent } from "./filtered-content.tsx"
import { FolderContent } from "./folder-content.tsx"
import { FolderRow } from "./folder-row.tsx"
import { SearchView } from "./search-view.tsx"

export function FolderTreeView({
  session,
  folder,
  onShow,
  state,
}: {
  session: Session
  // Undefined for the session's working folder.
  folder: string | undefined
  onShow: (folder: string) => void
  state: PluginState
}) {
  const listFolder = useListFolder()
  const openFile = useOpenFile()
  const { entries: statuses, ...statusFailure } = useGitStatus(session.id, folder)
  const marks = useMemo(() => gitMarks(statuses), [statuses])
  const [openFailure, setOpenFailure] = useState<({ path: string } & ActionFailure) | null>(null)
  const open = async (path: string) => {
    setOpenFailure(null)
    const failure = await openFile(session.id, path, undefined, folder)
    if (failure !== undefined) setOpenFailure({ path, ...failure })
  }
  const key = treeKey(session, folder)
  const [view, setView] = useState(() => state.remembered.get(key) ?? NOTHING_OPEN)
  const { tree, filter } = view
  useEffect(() => {
    state.remembered.set(key, view)
  }, [state, key, view])
  const latest = useRef(tree)
  useEffect(() => {
    latest.current = tree
  }, [tree])
  const setTree = (update: (current: FolderTree) => FolderTree) =>
    setView((current) => ({ ...current, tree: update(current.tree) }))
  const setFilter = (next: string) => setView((current) => ({ ...current, filter: next }))
  const searchHint = useKeyHint("Search in files", "files.searchText")
  const [searchFocus, setSearchFocus] = useState(0)
  const showSearch = () => {
    state.searchRequested = false
    setView((current) => ({ ...current, mode: "search" }))
    setSearchFocus((request) => request + 1)
  }
  useEffect(() => {
    if (state.searchRequested) showSearch()
    state.openSearch.add(showSearch)
    return () => {
      state.openSearch.delete(showSearch)
    }
  }, [state])
  const [searching, setSearching] = useState(filter.trim() !== "")
  // Only a click on Filter files moves the focus; a filter restored with the panel leaves it.
  const [openedByClick, setOpenedByClick] = useState(false)
  const stopSearching = () => {
    if (filter.trim() !== "") return
    setFilter("")
    setSearching(false)
  }

  const load = (path: string) => {
    setTree((current) =>
      // A folder listed before keeps its rows while it is listed again.
      current.folders.get(path)?.kind === "listed"
        ? current
        : { ...current, folders: new Map(current.folders).set(path, { kind: "loading" }) },
    )
    return listFolder(session.id, path, folder).then((listing) => {
      setTree((current) => withListing(current, path, listing))
      return listing
    })
  }

  // What was open in this session is listed again, as the agent may have changed it meanwhile.
  const [openOnMount] = useState(tree.open)
  useEffect(() => {
    for (const path of ["", ...openOnMount]) void load(path)
  }, [])

  useFolderChanges(
    session.id,
    (paths) => {
      void (async () => {
        // Parents first, so a folder deleted with its parent is never listed and reported missing.
        let batch: FolderTree = latest.current
        for (const changed of foldersToReload(batch, paths)) {
          if (batch.folders.get(changed)?.kind !== "listed") continue
          batch = withListing(batch, changed, await load(changed))
        }
      })()
    },
    folder,
  )

  const fileOnScreen = useFileOnScreen(session.id, folder)
  useEffect(() => {
    if (fileOnScreen === null) return
    const folders = ancestorsOf(fileOnScreen)
    setTree((current) => ({ ...current, open: new Set([...current.open, ...folders]) }))
    for (const folder of folders)
      if (latest.current.folders.get(folder) === undefined) void load(folder)
  }, [fileOnScreen])

  const [folderRevealId, setFolderRevealId] = useState<string | null>(null)
  const [pendingReveal, setPendingReveal] = useState<string | null>(null)
  // The tree skips an id it already revealed, so a repeated click passes through null first.
  useEffect(() => {
    if (pendingReveal === null) return
    setFolderRevealId(pendingReveal)
    setPendingReveal(null)
  }, [pendingReveal])
  // The file opened next takes over what the tree reveals.
  useEffect(() => setFolderRevealId(null), [fileOnScreen])
  const folderToReveal = useFolderToReveal(session.id)
  useEffect(() => {
    if (folderToReveal === null || folderToReveal.request <= state.handledReveal) return
    // The tree of the working folder, mounted in this one's place, follows the request.
    if (folder !== undefined) return onShow(session.workingFolder)
    state.handledReveal = folderToReveal.request
    const folders = [...ancestorsOf(folderToReveal.path), folderToReveal.path]
    setTree((current) => ({ ...current, open: new Set([...current.open, ...folders]) }))
    for (const folder of folders)
      if (latest.current.folders.get(folder) === undefined) void load(folder)
    setFilter("")
    setSearching(false)
    setFolderRevealId(null)
    setPendingReveal(folderToReveal.path)
  }, [folderToReveal])

  const closeAll = () => setTree((current) => ({ ...current, open: new Set() }))
  useEffect(() => {
    state.collapseAll.add(closeAll)
    return () => {
      state.collapseAll.delete(closeAll)
    }
  }, [state])

  const openFolder = (path: string) => {
    if (latest.current.open.has(path)) return
    setTree((current) => ({ ...current, open: new Set([...current.open, path]) }))
    if (latest.current.folders.get(path)?.kind !== "listed") void load(path)
  }
  const rows = useMemo(() => treeRows(listedFolders(tree), tree.open, marks), [tree, marks])
  const actions = useEntryActions({
    session,
    folder,
    rows,
    siblingsOf: (folder) => {
      const listing = tree.folders.get(folder)
      return listing?.kind === "listed" ? listing.entries : []
    },
    openFolder,
    openFile: open,
    fileOnScreen,
    state,
  })

  const toggle = (path: string) => {
    const opened = new Set(tree.open)
    if (opened.delete(path)) return setTree((current) => ({ ...current, open: opened }))
    opened.add(path)
    setTree((current) => ({ ...current, open: opened }))
    void load(path)
  }

  if (view.mode === "search")
    return (
      <SearchView
        session={session}
        folder={folder}
        form={view.search}
        setForm={(update) => setView((current) => ({ ...current, search: update(current.search) }))}
        focusRequest={searchFocus}
        onBack={() => setView((current) => ({ ...current, mode: "tree" }))}
      />
    )
  return (
    <Stack direction="column" gap={2} grow>
      <Stack direction="row" gap={1} align="center">
        {searching ? (
          <SearchField
            label="Filter files by name"
            placeholder="Filter files"
            value={filter}
            onChange={setFilter}
            autoFocus={openedByClick}
            onBlur={stopSearching}
            onEscape={stopSearching}
          />
        ) : (
          <>
            <FolderRow session={session} folder={folder} onShow={onShow} />
            <IconButton
              icon="search"
              label="Search in files"
              tooltip={searchHint}
              size="sm"
              onClick={showSearch}
            />
            <IconButton
              icon="funnel"
              label="Filter files"
              size="sm"
              onClick={() => {
                setOpenedByClick(true)
                setSearching(true)
              }}
            />
          </>
        )}
        <IconButton
          icon="collapse-all"
          label="Collapse all folders"
          size="sm"
          disabled={tree.open.size === 0}
          onClick={closeAll}
        />
      </Stack>
      {statusFailure.failure !== null && (
        <ErrorMessage
          message={statusFailure.failure.text}
          {...(statusFailure.failure.retryable && { onRetry: statusFailure.retry })}
        />
      )}
      {filter.trim() === "" ? (
        <FolderContent
          tree={tree}
          load={(path) => void load(path)}
          toggle={toggle}
          openFailure={openFailure}
          open={open}
          revealId={actions.revealId ?? folderRevealId ?? fileOnScreen}
          actions={actions}
        />
      ) : (
        <FilteredContent
          session={session}
          folder={folder}
          filter={filter}
          marks={marks}
          openFailure={openFailure}
          open={open}
          revealId={fileOnScreen}
        />
      )}
    </Stack>
  )
}

import { Effect, PubSub } from "effect"
import type {
  ChangeList,
  FileDiff,
  FolderChange,
  FolderEntry,
  GitStatusEntry,
  TextSearchQuery,
} from "@ivin/contracts/file"
import type { Session } from "@ivin/contracts/session"
import type { FakeCommittedChangeList, FakeFile, FakeServer } from "./types.ts"

export const makeFileStore = () => {
  const folders = new Map<string, ReadonlyArray<FolderEntry>>()
  const gitStatus = new Map<string, ReadonlyArray<GitStatusEntry>>()
  const changes = new Map<string, ChangeList | { readonly gitMessage: string }>()
  const diffs = new Map<string, FileDiff>()
  const committedChanges = new Map<
    string,
    FakeCommittedChangeList | { readonly gitMessage: string }
  >()
  const baseBranches: FakeServer["baseBranches"] = { origin: ["main"], local: ["main"] }
  const committedDiffs = new Map<string, FileDiff>()
  const discardFailures = new Map<string, string>()
  const diskChanges = Effect.runSync(
    PubSub.unbounded<{ readonly workingFolder: string; readonly change: FolderChange }>(),
  )
  const filesUnder = (folder: string, prefix: string): Array<string> =>
    (folders.get(folder) ?? [])
      .filter((entry) => !entry.ignored)
      .flatMap((entry) =>
        entry.kind === "file"
          ? [prefix + entry.name]
          : filesUnder(`${folder}/${entry.name}`, `${prefix}${entry.name}/`),
      )
  const listedFolders: Array<string> = []
  const textSearches: Array<TextSearchQuery> = []
  const entryCalls: Array<{ rpc: string; paths: ReadonlyArray<string> }> = []
  const byFolderThenName = (a: FolderEntry, b: FolderEntry) =>
    a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "folder" ? -1 : 1
  const splitPath = (path: string) => {
    const at = path.lastIndexOf("/")
    return { parent: at < 0 ? "" : path.slice(0, at), name: path.slice(at + 1) }
  }
  // As the server: "" is the working folder.
  const rootOf = (session: Session, folder: string | undefined) =>
    folder === undefined || folder === "" ? session.workingFolder : folder
  const absoluteIn = (workingFolder: string, path: string) =>
    path === "" ? workingFolder : `${workingFolder}/${path}`
  const addEntry = (workingFolder: string, path: string, entry: FolderEntry) => {
    const at = absoluteIn(workingFolder, splitPath(path).parent)
    folders.set(at, [...(folders.get(at) ?? []), entry].sort(byFolderThenName))
  }
  const removeEntry = (workingFolder: string, path: string) => {
    const { parent, name } = splitPath(path)
    const at = absoluteIn(workingFolder, parent)
    folders.set(
      at,
      (folders.get(at) ?? []).filter((entry) => entry.name !== name),
    )
  }
  const entryAt = (workingFolder: string, path: string) => {
    const { parent, name } = splitPath(path)
    return folders.get(absoluteIn(workingFolder, parent))?.find((entry) => entry.name === name)
  }
  // Copies the folder listings under `from` to `to`; `move` drops the old ones.
  const carryFolders = (workingFolder: string, from: string, to: string, move: boolean) => {
    const source = absoluteIn(workingFolder, from)
    // A copy, as the loop changes the map.
    for (const [key, entries] of Array.from(folders)) {
      if (key !== source && !key.startsWith(`${source}/`)) continue
      folders.set(`${absoluteIn(workingFolder, to)}${key.slice(source.length)}`, entries)
      if (move) folders.delete(key)
    }
  }
  const files = new Map<string, FakeFile>()
  return {
    folders,
    gitStatus,
    changes,
    diffs,
    committedChanges,
    baseBranches,
    committedDiffs,
    discardFailures,
    files,
    diskChanges,
    listedFolders,
    textSearches,
    entryCalls,
    fileListings: 0,
    diskChangeCount: 0,
    holdRead: null as Promise<void> | null,
    filesUnder,
    splitPath,
    rootOf,
    absoluteIn,
    addEntry,
    removeEntry,
    entryAt,
    carryFolders,
  }
}

export type FileStore = ReturnType<typeof makeFileStore>

export const fileControls = (store: FileStore) => ({
  folders: store.folders,
  listedFolders: store.listedFolders,
  gitStatus: store.gitStatus,
  changes: store.changes,
  diffs: store.diffs,
  committedChanges: store.committedChanges,
  baseBranches: store.baseBranches,
  committedDiffs: store.committedDiffs,
  discardFailures: store.discardFailures,
  fileListings: () => store.fileListings,
  changeOnDisk: (workingFolder: string, paths: ReadonlyArray<string>) => {
    store.diskChangeCount++
    Effect.runSync(PubSub.publish(store.diskChanges, { workingFolder, change: { paths } }))
  },
  files: store.files,
  unwritable: false,
  browsableFolders: null as FakeServer["browsableFolders"],
  entryCalls: store.entryCalls,
  entryFailure: null as FakeServer["entryFailure"],
  truncatedListing: false,
  textSearches: store.textSearches,
  holdNextRead: () => {
    let release!: () => void
    store.holdRead = new Promise<void>((resolve) => (release = resolve))
    return { release }
  },
})

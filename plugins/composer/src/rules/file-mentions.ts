import { indexFiles, rankFiles, type FileIndex } from "@ivin/plugin-api/ui"

// An `@` that starts a word; the listing is kept only while the draft holds one.
export const mentionsDraft = (text: string) => /(^|\s)@/.test(text)

export const MENTION_LIMIT = 50

export interface Mention {
  readonly path: string
  readonly folder: boolean
  // Positions in the name of the letters typed.
  readonly match: ReadonlyArray<number>
}

// Built once per listing; the folders are derived from the file paths.
export interface MentionIndex {
  readonly all: FileIndex
  readonly folders: ReadonlySet<string>
  readonly children: ReadonlyMap<string, ReadonlyArray<string>>
  readonly inFolder: Map<string, FileIndex>
}

export const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")))
export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)

export const indexMentions = (files: ReadonlyArray<string>): MentionIndex => {
  const folders = new Set<string>()
  for (const file of files)
    for (
      let folder = parentOf(file);
      folder !== "" && !folders.has(folder);
      folder = parentOf(folder)
    )
      folders.add(folder)
  const children = new Map<string, Array<string>>()
  for (const path of [...folders, ...files]) {
    const siblings = children.get(parentOf(path))
    if (siblings === undefined) children.set(parentOf(path), [path])
    else siblings.push(path)
  }
  return {
    all: indexFiles([...folders, ...files]),
    folders,
    children,
    inFolder: new Map(),
  }
}

const foldersFirst = (index: MentionIndex, paths: ReadonlyArray<string>) =>
  [...paths].sort(
    (a, b) =>
      Number(index.folders.has(b)) - Number(index.folders.has(a)) ||
      nameOf(a).localeCompare(nameOf(b)),
  )

// The letters alone rank every file and folder; `folder/` lists that folder's content, narrowed by what follows the slash.
export const mentionsFor = (index: MentionIndex, query: string): ReadonlyArray<Mention> => {
  const slash = query.lastIndexOf("/")
  const folder = slash === -1 ? "" : query.slice(0, slash).replace(/\/+$/, "")
  const letters = query.slice(slash + 1)
  const asMention = ({
    path,
    nameMatch,
  }: {
    path: string
    nameMatch: ReadonlyArray<number> | null
  }) => ({
    path,
    folder: index.folders.has(path),
    match: nameMatch ?? [],
  })
  if (slash === -1 && letters !== "")
    return rankFiles(index.all, letters, MENTION_LIMIT).map(asMention)
  const inside = index.children.get(folder)
  if (inside === undefined) return []
  if (letters === "")
    return foldersFirst(index, inside)
      .slice(0, MENTION_LIMIT)
      .map((path) => asMention({ path, nameMatch: null }))
  let scoped = index.inFolder.get(folder)
  if (scoped === undefined) {
    scoped = indexFiles(inside.map(nameOf))
    index.inFolder.set(folder, scoped)
  }
  return rankFiles(scoped, letters, MENTION_LIMIT).map(({ path, nameMatch }) =>
    asMention({ path: folder === "" ? path : `${folder}/${path}`, nameMatch }),
  )
}

// Only the quoted form (`@"/a b/c"`) reads as one path for the agent when it has a space.
export const quoted = (path: string) => (/\s/.test(path) ? `"${path}"` : path)

export const startsAtRoot = (query: string) => query.startsWith("/") || query.startsWith("~/")

export const isOutsideQuery = (query: string) => query.startsWith("../")

// What picking a folder puts after `@`: open-quoted when its path holds a space, so the word goes on.
export const folderInsert = (path: string) => (/\s/.test(path) ? `"${path}` : path)

export const outsideFolderOf = (query: string) => query.slice(0, query.lastIndexOf("/") + 1)

// The folder of the last `@../…` word of the draft, or null when it holds none.
export const outsideDraftFolder = (text: string): string | null => {
  const last = [...text.matchAll(/(?:^|\s)@(?:"(\.\.\/[^"\n]*)"?|(\.\.\/\S*))/g)].at(-1)
  const query = last?.[1] ?? last?.[2]
  return query === undefined ? null : outsideFolderOf(query)
}

export interface OutsideEntry {
  readonly name: string
  readonly folder: boolean
}

export interface OutsideMention extends OutsideEntry {
  readonly match: ReadonlyArray<number>
}

// `entries` come folders first; the letters after the last slash narrow and rank them by name.
export const outsideMentionsFor = (
  entries: ReadonlyArray<OutsideEntry>,
  query: string,
): ReadonlyArray<OutsideMention> => {
  const letters = query.slice(query.lastIndexOf("/") + 1)
  if (letters === "")
    return entries.slice(0, MENTION_LIMIT).map((entry) => ({ ...entry, match: [] }))
  const byName = new Map(entries.map((entry) => [entry.name, entry]))
  return rankFiles(indexFiles(entries.map((entry) => entry.name)), letters, MENTION_LIMIT).map(
    ({ path, nameMatch }) => ({ ...byName.get(path)!, match: nameMatch ?? [] }),
  )
}

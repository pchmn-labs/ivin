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

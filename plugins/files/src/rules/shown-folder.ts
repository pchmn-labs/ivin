import type { Session } from "@ivin/plugin-api/ui"

type Where = Pick<Session, "id" | "workingFolder">

// The checkout or worktree a session's Files tab shows in place of its working folder.
export interface ShownFolder {
  // The working folder it was picked from: once the session moves, the tab shows its new one.
  readonly workingFolder: string
  readonly folder: string
}

// Undefined while the tab shows the working folder, as the host's file calls take it.
export const shownFolderOf = (
  shown: ReadonlyMap<string, ShownFolder>,
  session: Where,
): string | undefined => {
  const picked = shown.get(session.id)
  return picked === undefined ||
    picked.workingFolder !== session.workingFolder ||
    picked.folder === session.workingFolder
    ? undefined
    : picked.folder
}

export const withShownFolder = (
  shown: ReadonlyMap<string, ShownFolder>,
  session: Where,
  folder: string,
): ReadonlyMap<string, ShownFolder> => {
  const next = new Map(shown)
  if (folder === session.workingFolder) next.delete(session.id)
  else next.set(session.id, { workingFolder: session.workingFolder, folder })
  return next
}

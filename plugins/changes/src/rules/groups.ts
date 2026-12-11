export const UNCOMMITTED = "uncommitted"
export const COMMITTED = "committed"
// One committed group per repository, in a working folder of several.
export const committedGroupOf = (repository: string | undefined) =>
  repository === undefined ? COMMITTED : `${COMMITTED}/${repository}`
export const isCommittedGroup = (id: string) => id === COMMITTED || id.startsWith(`${COMMITTED}/`)
// The list's keybinding area, where `changes.discard` and `changes.discardAll` apply.
export const AREA = "changes"

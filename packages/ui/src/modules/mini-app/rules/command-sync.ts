import type { MiniAppCommandEntry } from "@ivin/contracts/mini-app"

// The commands the selected project's palette runs: its mini-apps' and the user's, its own winning
// an id both give, as the server picks them.
export const visibleCommands = (
  entries: ReadonlyArray<MiniAppCommandEntry>,
  projectPath: string | null,
): ReadonlyArray<MiniAppCommandEntry> => {
  const byId = new Map<string, MiniAppCommandEntry>()
  for (const entry of entries) {
    if (entry.projectPath !== null && entry.projectPath !== projectPath) continue
    const kept = byId.get(entry.id)
    if (kept === undefined || (kept.projectPath === null && entry.projectPath !== null)) {
      byId.set(entry.id, entry)
    }
  }
  return [...byId.values()]
}

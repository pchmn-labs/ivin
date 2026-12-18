import type { MiniAppCommandEntry } from "@ivin/contracts/mini-app"

export interface CommandSync {
  readonly added: ReadonlyArray<MiniAppCommandEntry>
  // Same id, another title or mini-app name.
  readonly changed: ReadonlyArray<MiniAppCommandEntry>
  readonly removed: ReadonlyArray<string>
}

export const syncCommands = (
  previous: ReadonlyArray<MiniAppCommandEntry>,
  next: ReadonlyArray<MiniAppCommandEntry>,
): CommandSync => {
  const before = new Map(previous.map((entry) => [entry.id, entry]))
  const after = new Set(next.map((entry) => entry.id))
  return {
    added: next.filter((entry) => !before.has(entry.id)),
    changed: next.filter((entry) => {
      const old = before.get(entry.id)
      return old !== undefined && (old.title !== entry.title || old.appName !== entry.appName)
    }),
    removed: previous.filter((entry) => !after.has(entry.id)).map((entry) => entry.id),
  }
}

import { existsSync, renameSync } from "node:fs"

// The -wal and -shm files go too: left behind, SQLite would replay them into the new database.
export const moveDatabaseAside = (database: string, now: Date): string => {
  const day = now.toISOString().slice(0, 10)
  let target = `${database}.corrupt-${day}`
  for (let n = 2; existsSync(target); n++) target = `${database}.corrupt-${day}-${n}`
  renameSync(database, target)
  for (const suffix of ["-wal", "-shm"]) {
    if (existsSync(database + suffix)) renameSync(database + suffix, target + suffix)
  }
  return target
}

import type { FileList } from "@ivin/contracts/file"

export const isSortedUnique = (paths: ReadonlyArray<string>) =>
  paths.every((path, at) => at === 0 || paths[at - 1]! < path)

// A list already sorted, without duplicates and within the limit is returned as it is, not copied.
export const limitFiles = (paths: ReadonlyArray<string>, limit: number): FileList => {
  if (paths.length <= limit && isSortedUnique(paths)) return { paths, truncated: false }
  const sorted = [...new Set(paths)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return { paths: sorted.slice(0, limit), truncated: sorted.length > limit }
}

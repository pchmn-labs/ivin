import type { Change, ChangeStatus } from "@ivin/contracts/file"

const statusOf = (letter: string): ChangeStatus => {
  if (letter === "A") return "added"
  if (letter === "D") return "deleted"
  if (letter === "R") return "renamed"
  return "modified"
}

const countOf = (field: string) => (field === "-" ? null : Number(field))

// From `git diff -z -M --raw --numstat`, which prints its raw records then its numstat ones, and
// `git ls-files --others -z`.
export const parseChanges = (diff: string, untracked: string): ReadonlyArray<Change> => {
  const counts = new Map<string, { added: number | null; deleted: number | null }>()
  const entries: { letter: string; previousPath: string | null; path: string }[] = []
  const fields = diff.split("\0")
  for (let index = 0; index < fields.length; index++) {
    const field = fields[index] as string
    if (field === "") continue
    if (field.startsWith(":")) {
      const letter = field.slice(field.lastIndexOf(" ") + 1).charAt(0)
      const previousPath = letter === "R" || letter === "C" ? (fields[++index] as string) : null
      entries.push({ letter, previousPath, path: fields[++index] as string })
      continue
    }
    const first = field.indexOf("\t")
    const second = field.indexOf("\t", first + 1)
    const path = field.slice(second + 1)
    // A rename leaves the path empty and carries its old and new paths as the next fields.
    const key = path === "" ? (fields[(index += 2)] ?? "") : path
    counts.set(key, {
      added: countOf(field.slice(0, first)),
      deleted: countOf(field.slice(first + 1, second)),
    })
  }

  const changes: Change[] = []
  for (const { letter, previousPath, path } of entries) {
    const status = statusOf(letter)
    const { added = null, deleted = null } = counts.get(path) ?? {}
    changes.push({
      path,
      previousPath: status === "renamed" ? previousPath : null,
      status,
      added,
      deleted,
    })
  }
  for (const path of untracked.split("\0"))
    // A nested repository, such as a worktree, ends with a slash: none of its files is a change.
    if (path !== "" && !path.endsWith("/"))
      changes.push({ path, previousPath: null, status: "untracked", added: null, deleted: null })

  return changes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

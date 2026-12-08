export const WORKTREE_INCLUDE_FILE = ".worktreeinclude"

// An ignored folder is listed whole, so the `.env` files of node_modules and the like are left out.
export const envFiles = (ignoredEntries: ReadonlyArray<string>) =>
  ignoredEntries.filter(
    (entry) => !entry.endsWith("/") && (entry.split("/").at(-1) ?? "").startsWith(".env"),
  )

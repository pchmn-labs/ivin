export const WORKTREE_INCLUDE_FILE = ".worktreeinclude"

// An ignored folder comes back as one `dir/` entry, so its `.env` files are left out.
export const envFiles = (ignoredEntries: ReadonlyArray<string>) =>
  ignoredEntries.filter(
    (entry) => !entry.endsWith("/") && (entry.split("/").at(-1) ?? "").startsWith(".env"),
  )

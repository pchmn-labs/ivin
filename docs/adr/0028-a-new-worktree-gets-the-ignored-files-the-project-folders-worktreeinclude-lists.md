# A new worktree gets the ignored files the project folder's .worktreeinclude lists

A worktree holds only what git tracks, so files git ignores, such as `.env`, stayed in the project folder and the app did not start in a worktree ivin made. Now ivin copies into a new worktree the ignored files that match the project folder's `.worktreeinclude`, in gitignore syntax. With no `.worktreeinclude`, nothing is copied, and a failed copy never stops the worktree's creation.

## Considered options

- **Copying the ignored `.env*` files when there is no `.worktreeinclude`**: rejected because secrets would spread into every worktree of every project without the user asking for it.
- **A setting in ivin**: rejected because `.worktreeinclude` is what Claude Code reads, so a project that has one works in both.
- **Symlinks to the project folder's files**: rejected because an agent editing the worktree's `.env` would change the project folder's.

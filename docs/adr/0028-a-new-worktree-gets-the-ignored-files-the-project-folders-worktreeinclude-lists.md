# A new worktree gets the ignored files the project folder's .worktreeinclude lists

A worktree holds only what git tracks. The files git ignores, such as `.env`, `apps/server/.env` or a local settings file, stayed in the project folder, so the app did not start in a worktree ivin made until the user copied them by hand.

Now, right after `git worktree add`, ivin copies into the worktree the project folder's untracked files that git ignores and that match the patterns of the project folder's `.worktreeinclude`, in gitignore syntax, inside ignored folders too. With no `.worktreeinclude`, nothing is copied. A file already in the worktree is kept, and a failed listing or copy is logged without stopping the worktree's creation. It applies to a session's worktree and to each worktree of a workspace's working folder, not to a worktree made outside ivin.

## Considered options

- **Copying the ignored `.env*` files when there is no `.worktreeinclude`**: rejected because secrets would spread into every worktree of every project without the user asking for it.
- **A setting in ivin**: rejected because `.worktreeinclude` is what Claude Code reads, so a project that has one works in both.
- **Symlinks to the project folder's files**: rejected because an agent editing the worktree's `.env` would change the project folder's.

## Consequences

- A project needs a `.worktreeinclude` before its worktrees get any ignored file.
- A copy is taken once: a later change to the project folder's file does not reach the worktree.

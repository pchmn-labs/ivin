# A new worktree gets the project folder's ignored .env files, or those .worktreeinclude lists

A worktree holds only what git tracks. The files git ignores, such as `.env`, `apps/server/.env` or `.env.local`, stayed in the project folder, so the app did not start in a worktree ivin made until the user copied them by hand.

Now, right after `git worktree add`, ivin copies into the worktree the project folder's untracked files that git ignores and that match the patterns of the project folder's `.worktreeinclude`, in gitignore syntax, when that file exists, or else every such file whose name starts with `.env`. A `.worktreeinclude` reaches into ignored folders; the `.env` default leaves out the files inside an ignored folder, such as `node_modules/`. A file already in the worktree is kept, and a failed listing or copy is logged without stopping the worktree's creation. It applies to a session's worktree and to each worktree of a workspace's working folder, not to a worktree made outside ivin.

## Considered options

- **`.env` files only**: rejected because a project may need other ignored files, such as a local settings file or a certificate.
- **`.worktreeinclude` only**: rejected because a project without one, the usual case, would still get nothing.
- **A setting in ivin**: rejected because `.worktreeinclude` is what Claude Code reads, so a project that has one works in both.
- **Symlinks to the project folder's files**: rejected because an agent editing the worktree's `.env` would change the project folder's.

## Consequences

- Secrets in `.env` files are copied into each worktree, inside the same project folder or under `~/.ivin/worktrees/`, and stay there until the worktree is removed.
- A copy is taken once: a later change to the project folder's file does not reach the worktree.

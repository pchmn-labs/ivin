# Worktree

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `worktree` module. The design shared by every module is in [the architecture](README.md).

- Worktrees are never stored: the server reads them from git, and a branch is picked from git's answer at that moment, because git refuses to check a branch out twice.
- A workspace session's worktrees are made all or none: every base is found before the first one is made, and when one creation fails all are removed and the message is not sent.
- **Removing merged worktrees.** The checkout is never removed, nor a worktree something still uses (a session with an open tab or running agent, a [terminal](terminal.md)) or one with local changes; this is checked again just before removal. A squash-merged branch counts as merged. On a workspace, a closed session's worktree goes without sweeping that folder's `.worktrees/`, which may hold another project's sessions.
- **Git safety.** Every git command runs in a folder inside a trusted project or is refused before git starts ([project](project.md)). The `Git` port stops a repository's own config from running a command, but leaves clean and smudge filters, commit hooks and the fetch's credential settings, because Git LFS and a user's own setup rely on them. A command that writes the working tree gets a far longer time limit, since LFS can take minutes.
- Outside a git repository the lists are empty; inside one, a failure is an error, never an empty list.

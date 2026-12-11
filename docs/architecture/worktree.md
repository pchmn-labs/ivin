# Worktree

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `worktree` module. The design shared by every module is in [the architecture](README.md).

- Worktrees are never stored: the server reads them from git. Every git operation goes through the `Git` port; the decisions are pure rules fed with git's answers.
- A workspace session's working folder holds one worktree per project folder that is a git repository (`createWorkspaceWorkingFolder`). Every base is found before the first worktree is made, and when one creation fails all are removed and the message is not sent.
- `copyLocalFiles` never replaces a file and never fails the creation ([ADR-0028](../adr/0028-a-new-worktree-gets-the-ignored-files-the-project-folders-worktreeinclude-lists.md)).
- Picking a branch is resolved from git's answers at that moment, because git refuses to check a branch out twice; a refused checkout changes nothing.
- **Removing merged worktrees.** The checkout is never removed, nor a worktree something still uses (a session with an open tab or running agent, a [terminal](terminal.md)) or one with local changes; this is checked again just before removal. A squash-merged branch counts as merged. On a workspace, a closed session's worktree goes without sweeping that folder's `.worktrees/`, which may hold another project's sessions.
- **Git safety.** Every git command runs in a folder inside a trusted project or is refused before git starts ([project](project.md), [ADR-0010](../adr/0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)). The flags that stop a repository's own config from running a command are in the `Git` port. Clean and smudge filters, commit hooks and the fetch's credential settings still apply, because Git LFS and a user's own setup rely on them.
- A git command that writes the working tree has a far longer time limit than the others, because smudge filters such as Git LFS's can take minutes.
- Outside a git repository the lists are empty; inside one, a failure is an error, never an empty list. Removing merged worktrees treats a failed listing as nothing to remove.

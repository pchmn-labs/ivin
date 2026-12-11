# Project

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `project` module. The design shared by every module is in [the architecture](README.md).

- Trust is stored per folder, by its real path ([ADR-0010](../adr/0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)). It is read from files alone, with no git command, since it guards git: a worktree made outside ivin is trusted when its repository's checkout is and the two point at each other. The server checks it before every git command and before a message starts an agent.
- A `.code-workspace` project reads its folders from the file each time the projects are listed. Every folder is checked before anything is stored or any git command runs; a workspace session outside a working folder of worktrees needs every project folder trusted, since its folder may be none of them.
- A project's icon is stored per project path, so it survives closing and reopening the project, and an image is copied into `~/.ivin/project-icons/`, so it survives the original moving.

# Terminal

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `terminal` module. The design shared by every module is in [the architecture](README.md). Why xterm.js and `node-pty`: [ADR-0021](../adr/0021-the-terminal-emulator-is-xterm-js-and-its-shell-runs-in-the-server-through-node-pty.md).

- Terminals live in the server's memory only, and open only in a trusted project, as git does ([ADR-0010](../adr/0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)).
- The shell gets `IVIN_SESSION_ID`, so `ivin` commands typed in it apply to its session.
- node-pty does not throw when the shell or folder is missing: the shell exits at once. The UI learns a terminal `failed` through `terminal.watch`, never from `terminal.open`'s answer.
- The shell starts once its screen sends its size, because a shell started at another width formats its first lines wrong (zsh's `%` mark).
- A reader that falls too far behind gets a `reset` with the scrollback instead of the queued chunks, so a slow window never grows an unbounded queue on the server.
- A terminal closes with every way its session leaves its folder: its tab, archive, delete, a move to another working folder, its project, and the server's stop. Removing merged worktrees skips one that holds an open terminal ([worktree](worktree.md)).
- The packaged app ships `node-pty` unpacked beside the bundle, because `spawn-helper` cannot run from inside `app.asar`.

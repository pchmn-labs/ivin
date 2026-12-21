# File

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `file` module. The design shared by every module is in [the architecture](README.md).

## Reading and paths

- A path outside the working folder opens read-only and is never followed on disk or written ([ADR-0015](../adr/0015-the-file-view-reads-a-file-outside-the-working-folder-read-only-when-the-user-opens-it.md)). `OPEN_FOLDER` refuses a macOS `.app` bundle, since `shell.openPath` would run it.
- A file that would freeze the window is never sent, and an SVG is shown through an `<img>`, so its scripts never run.

## Listing, watching, git

- A git failure is never an empty result: a folder outside a repository is told apart from a failure.
- Git commands that run on every change use `--no-optional-locks`, so they never rewrite the index the watcher follows; every command taking paths uses `--literal-pathspecs`, so `[id].ts` never matches `i.ts`.
- `ChangeFeed` counts a batch before any reader gets it, so a reader never gets a listing older than the batch it reads after.
- Committed changes compare against the merge base from local refs with no fetch, so what the base gained since (squash merges included) stays out. The base the user picks never changes a pull request.
- Discarding changes discards only the paths the user confirmed, so a file the agent writes while the dialog is open stays.
- A watch that fails, of the folder or of a linked worktree's git folder, sends one `watchStopped` item naming the folder, which the UI announces while the session's tab stays open. The watcher's queue holds each path once until it is read, so it grows with the folder, not with its events.
- The UI keys changes and watches by session and working folder, since a watch keeps the folder it opened with.

## Writing

- A write is refused when the file changed since the client read it, and goes through a temporary file so no reader sees it half written.
- Creating, moving and copying never follow the entry's own symlink and never replace an existing entry.
- Unsaved edits survive a session switch; archiving, deleting or closing the project of such a session asks first.

## TypeScript help

[ADR-0022](../adr/0022-the-file-view-gets-typescript-help-from-the-projects-tsgo-run-by-the-server.md) is the decision; what it leaves out:

- Trust is checked on the file and on the folder its tsgo runs in, not on the session's working folder.
- The `tsgo` on `PATH` is never used, and two worktrees never share a server.
- tsgo takes one `initialize` per process, so a window that reloads restarts it.
- Completion is our own source, not `lsp-client`'s, because tsgo lists a space as a trigger. An auto-import's edits arrive only on `completionItem/resolve`.

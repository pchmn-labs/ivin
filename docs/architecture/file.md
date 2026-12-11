# File

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `file` module. The design shared by every module is in [the architecture](README.md).

## Reading and paths

- A path outside the working folder opens read-only and is never followed on disk or written ([ADR-0015](../adr/0015-the-file-view-reads-a-file-outside-the-working-folder-read-only-when-the-user-opens-it.md)). The desktop's `OPEN_FOLDER` refuses a macOS `.app` bundle, since `shell.openPath` would run it.
- `inlineCodeTarget` decides which inline code links to a file ([ADR-0020](../adr/0020-inline-code-opens-a-relative-path-when-the-working-folder-lists-it-or-the-disk-has-the-file.md)).
- A `folder` argument on the Files calls must be one of the session's browsable folders and gets the same path checks as the working folder (`sessionIn`); the changes calls always use the working folder.
- `file.readFile` never sends a file that would freeze the window (`FILE_SIZE_LIMIT`, `IMAGE_SIZE_LIMIT`). An SVG is shown through an `<img>`, so its scripts never run.
- `file.listOutsideFolder` lists by names only, with no git ([ADR-0025](../adr/0025-the-at-menu-lists-the-folders-above-the-project-folder-by-names-only-when-the-user-types-at-dot-dot-slash.md)).

## Listing, watching, git

- A git failure is never an empty result: a folder outside a repository is told apart from a failure.
- Git commands that run on every change use `--no-optional-locks`, so they never rewrite the index the watcher follows; every command taking paths uses `--literal-pathspecs`, so `[id].ts` never matches `i.ts`. The flags that keep a repository's own config from running a command are in [worktree](worktree.md).
- `ChangeFeed` shares one filtered feed and one file listing per real folder path, and must count a batch before any reader gets it, so a reader never gets a listing older than the batch it reads after.
- `file.listCommittedChanges` compares against the merge base from local refs with no fetch, so what the base gained since (squash merges included) stays out. The base the user picks is kept in the window only and never changes a pull request.
- `file.discardChanges` discards only the paths the user confirmed, so a file the agent writes while the dialog is open stays.
- The UI keys changes and watches by session and working folder, since `file.watch` keeps the folder it opened with.
- `file.searchText` sets git's colours on the command line so the user's config cannot change the parse (`parseGrepLine`).

## Writing

- `file.writeFile` refuses when the file changed since the client read it (`version`), and writes through a temporary file so no reader sees a half-written file.
- `createFile`, `createFolder`, `moveEntry` and `copyEntry` never follow the entry's own symlink and never replace an existing entry. The name rules live in `@ivin/plugin-api/file-name`, shared by the server and the Files plugin.
- Unsaved edits survive a session switch, and archiving, deleting or closing the project of such a session asks first.

## TypeScript help

[ADR-0022](../adr/0022-the-file-view-gets-typescript-help-from-the-projects-tsgo-run-by-the-server.md) is the decision; what it leaves out:

- Trust is checked on the file and on the folder its tsgo runs in, not on the session's working folder.
- `languageServer.resolve` never uses the `tsgo` on `PATH`, and two worktrees never share a server.
- tsgo takes one `initialize` per process, so a window that reloads restarts it.
- Completion is our own source, not `lsp-client`'s: it must not ask on a space, which tsgo lists as a trigger. An auto-import's edits arrive only on `completionItem/resolve`.
- `FileView` passes the editor's commands at `Prec.high`, so a plugin keymap at `Prec.highest` still wins.

# ivin — architecture

ivin is a desktop app to run and supervise coding agents (Claude Code, Codex, ACP agents), built so that **the user's agents can change it**: through files and a CLI for anything declarative, and through TypeScript plugins for anything else.

It replaces a fork of MonoCode that grew to 167 commits, 54 features and 142 touched upstream files, where every feature was first shaped by the cost of the next upstream merge. ivin starts from what that fork taught: which extension points a real feature set needs (see [Porting the fork](#porting-the-monocode-fork)).

## Principles

1. **Everything is a plugin, including our own features.** Built-in features use the public plugin API. If one can't, the API is missing something; fix the API, not the feature. The API stays free to break until the fork is replaced (see [API stability](#api-stability)): it is shaped by porting real features, not designed ahead of them.
2. **Files and a CLI before tools.** Settings, themes and keybindings live in watched files, and they and session annotations are reachable through the `ivin` CLI. Agents already master files and shells, on every harness, with no injection. MCP comes later, only as an optimisation.
3. **A broken plugin must not take the app down, and the app always recovers.** Agents write most plugins. Server halves run in their own process, which can be killed without touching running sessions; UI errors are contained to the plugin's slot where React allows it, and safe mode covers the rest. Errors are reported where the agent can read them.
4. **Don't reinvent the harness layer.** Provider protocols come from T3 Code and MonoCode (both MIT; code copied from them is credited in `NOTICE`).
5. **Light and leak-free by default.** Every feature is built to hold only what it needs (see [Performance and memory](#performance-and-memory)).
6. **Effect inside, plain TypeScript at the edge.** The core is written with Effect v4; the plugin API is functions, promises and React hooks.
7. **No harness is special.** ivin runs sessions on several harnesses (Claude Code, Codex, ACP agents), and Claude Code is one implementation of the `HarnessProvider` port among them. Only a provider's own module in `packages/harness` knows a harness's protocol, flags, names or tools; everything else speaks of "the agent" and reads the session's harness when it must show its name, mark or run options.

## Stack

| Concern | Choice | Why |
|---|---|---|
| Shell | Electron | Node in the backend, so plugins have a backend half in TS; one Chromium everywhere; most mature desktop runtime |
| UI | React + TypeScript | What agents write best; plugin UI is just React components |
| Terminal | xterm.js 6, with `node-pty` in the server | The PTY only speaks bytes over RPC, so the emulator stays behind one adapter in the UI ([ADR-0021](../adr/0021-the-terminal-emulator-is-xterm-js-and-its-shell-runs-in-the-server-through-node-pty.md)) |
| Code view | CodeMirror 6 | Viewport rendering and incremental parsing keep a large file responsive; each language package loads only when a file of its language opens. One setup (`core/components/code-view`) for reading, editing and diffs |
| TypeScript help | `tsgo --lsp` from the project, or the one that ships with the app, run by the server; `@codemirror/lsp-client` in the window | The server relays the language server's JSON-RPC over RPC, as it does a terminal's bytes, and no tsgo runs in an untrusted project ([ADR-0022](../adr/0022-the-file-view-gets-typescript-help-from-the-projects-tsgo-run-by-the-server.md)) |
| UI state | Effect `Atom` (`effect/reactivity`) + `@effect/atom-react` | One model from server to screen: RPC streams feed atoms, components read atoms |
| Core | Effect v4 (stable since 2026-09-30) | Long-lived processes, streams, cancellation and scoped resources are the harness layer's daily work |
| Contracts | Effect `Schema` | One definition for RPC payloads, persisted data and transcript parsing |
| Storage | SQLite (`node:sqlite`) | Sessions, transcript events, plugin storage; files stay files. No native module to rebuild; checked in a `utilityProcess` on Electron 45 (WAL, JSON operators, FTS5) |
| Plugin build | Rolldown (Oxc transform), in process | Plugins are `.ts` sources compiled on load; no build step for the author. Same bundler as Vite, so app and plugins resolve and transform code the same way |
| Toolchain | VoidZero stack, through Vite+ (`vp`) | One CLI and one parser (Oxc) for dev server, build, tests, lint and format |
| Monorepo | pnpm workspaces, `vp` task runner | |

### Toolchain

All build and quality tools but one come from the VoidZero open-source stack (MIT):

| Tool | Used for |
|---|---|
| Vite (Rolldown-based) | renderer dev server with HMR, renderer build |
| tsdown | `main`, `preload`, `server`, `cli` and the publishable packages (`contracts`, `plugin-api`) |
| Rolldown | plugin compilation at runtime (its JS API, with host modules as externals) |
| TypeScript 5 compiler (JavaScript) | `ivin plugin check`, at runtime, from a copy that ships beside the server bundle; the native TypeScript 7 of the repo has no stable JS API |
| Vitest | unit and component tests; Vitest browser mode for UI tests |
| Oxlint | lint, with type-aware rules; it also enforces the import rules of the [code layout](#code-layout) and the style rules of the UI's TSX |
| Oxfmt | format |
| Vite+ (`vp`) | single entry point for the above, cached monorepo tasks, Node and pnpm versions |

Stylelint (MIT) lints the UI's CSS against its colour and token rules, as Oxlint reads no CSS; `pnpm lint` runs both.

Vite+ is still in beta: the repo keeps a plain config per tool, so dropping `vp` for direct tool calls stays a script change. `vp lint` and `vp fmt` are passed their config with `-c` (`.oxlintrc.json`, `.oxfmtrc.json`), because `vp` only reads such options from `vite.config.ts`; `vp check` has no `-c` and is not used. Each package that bundles keeps its options in `tsdown.config.ts`, and its `vite.config.ts` imports them as `pack`. Build, dev and type-check tasks run through `vp run`. Electron packaging (electron-builder) and end-to-end tests (Playwright driving Electron) are outside this stack.

GPUI (or any native Rust UI) was considered and rejected: UI plugins in Rust mean WASM or dynamic libraries with no stable ABI, and Zed itself can't offer UI extensions on it. Tauri was rejected because its backend is Rust, which would confine plugins to the webview.

Effect v4 is recent, so agents will often write v3 idioms in the core. That cost is accepted and kept away from plugin authors by principle 6; the core's `AGENTS.md` must point at the v4 docs and at in-repo examples.

## Processes

```
┌────────────── Electron main ──────────────┐
│ windows, menus, native dialogs            │
│ spawns ↓, brokers ports, safe mode        │
└───────┬───────────────────────┬───────────┘
        │ MessagePort (RPC)     │
┌───────▼────────────┐  ┌───────▼────────────────────────┐     ┌──────────────────────┐
│ renderer (React)   │  │ server (utilityProcess, Effect)│ RPC │ plugin host          │
│ UI + plugin UI     │◄─┤ sessions, harnesses, git, gh,  │◄───►│ (utilityProcess)     │
│ halves             │  │ store, file watchers, plugin   │     │ plugin server halves │
└────────────────────┘  │ build, CLI socket              │     └──────────────────────┘
                        └───────▲────────────────────────┘
                                │ unix socket
                        ┌───────┴────────┐
                        │ `ivin` CLI     │  ← agents, scripts, the user
                        └────────────────┘
```

- **server** runs in an Electron `utilityProcess`, so a slow git call never freezes the window, and the same server can later run headless (remote machine, web client, mobile) like T3 Code's. Agent processes are its children, so nothing a plugin does may run inside it.
- **plugin host** is a second process, a child of the server (the Electron binary run as Node in the desktop app, from a file outside the asar), that runs the plugins' server halves in worker threads, its main thread running no plugin code. Each server half belongs to a group, and each group has one worker: `builtin` for the built-in plugins, `shared` for the user and project plugins, and `quarantine:<plugin id>` for one user or project plugin alone (see [Quarantine](#quarantine)). A group's worker starts with the first plugin activated in it, so a window with no user server half runs one worker. A plugin that loops or crashes takes its group's worker down, not the other groups nor the server: sessions keep running, and the server replaces that worker without the faulty plugin (see [Error isolation](#error-isolation)). The server and the host talk over the child's IPC channel with the `PluginHostRpcs` contract, and the server starts the host only when main gives it `--plugin-host`.
- **main** stays thin: windows, OS integration, and the crash bookkeeping behind safe mode.
  The window never leaves the page it loaded. A mail link goes to the system through `shell.openExternal`, and any other navigation that is not to a web address is dropped. A web (`http:` or `https:`) link follows the `browser` plugin's setting **Open web links in** (`ivin` or `Default browser`; ⌘-click on macOS, Ctrl-click elsewhere, or a middle click, takes the other one). The window routes a clicked link itself: one listener on the document takes every click on an `<a href="http…">` that nothing handled, and the session it opens beside is the one whose tab or card holds the link (`data-link-session`), else the session on screen. The terminal routes its links through the same function. A link that still reaches main, such as a plugin's `window.open`, goes back to the window (`ivin:web-link`, ⌘-click being a `background-tab` disposition), which routes it the same way. In ivin, the link selects the session's `browser/page` view whose page shows that address now (its `useLive` `url`, or the last one it gave if the session left the screen since), else opens a new one, and selects the session's tab when it is not on screen; with no session open, or the `browser` plugin turned off, it opens in the default browser (`window.ivin.openExternal`).
- **Web pages.** A page of the browser view, or of any plugin's `WebPage`, is a `WebContentsView` that main creates over the window, in the partition `persist:browser` that every page shares and that is kept across relaunches, sandboxed, with no preload ([ADR-0027](../adr/0027-a-web-page-is-a-view-of-the-desktop-app-laid-over-the-window-in-one-storage-for-every-page.md)). The window names each page by a key and drives it over IPC (`ivin:web-page:*`: open, bounds, navigate, back, forward, reload, stop, focus, capture, close); main reports each page's address, title, history and failure back, and refuses those calls from anything but the window. The pages present themselves as Chrome, because some sites refuse to sign in Electron: the app-wide user agent, which workers read too, is Chrome's without Electron and ivin, while the window keeps its own. Every navigation also carries the `Sec-CH-UA` client hints that Electron sends on subresources only. A link a page opens in a new tab loads in the same page; a navigation to anything but a web address is dropped, a mail link going to the system. Main closes every page when the window reloads.
- **One RPC contract, several transports.** `packages/contracts` defines every request and stream once with Effect `Schema`. The renderer reaches it over a `MessagePort`, the plugin host over its child process's IPC channel, the CLI over a unix socket (`~/.ivin/run/ivin.sock`, mode 0600, one JSON message per line, limited to the CLI's RPCs), and a headless client later over a WebSocket. Every CLI command is an RPC the UI can call. A handler that dies fails only its own request: the RPC server runs with `disableFatalDefects`, so the connection's other streams keep running. `~/.ivin` and its log folders are created readable by the user only (mode 0700).

## Repository layout

```
apps/                 what runs: each has a `main` and is imported by nothing
  desktop/            Electron main + preload, packaging. Thin, flat
  server/src/
    rpc/              the public seam: one handler per RPC, a use case given its dependencies; composes the Layers that need no configuration
    modules/<subject>/
      rules/          pure and synchronous
      usecases/       Effect programs, one file per intention, the ports they need, and the stateful Layers that need no outside
      adapters/       Layers that reach the outside: SQLite, child processes, file watchers, sockets
    shared/
    main.ts           adds the configured Layers (paths, the harness, the database) and starts the server
  server/src/plugin-host.ts   entry of the plugin host process, built alone to `plugin-host.js`: talks to the server and relays to each group's worker
  server/src/plugin-worker.ts a worker thread of the host, one per group, built alone to `plugin-worker.js`: loads server halves, implements `ctx`
  cli/                `ivin` binary (thin RPC client). Flat, one file per command
packages/             what is imported
  contracts/          Schema only, one file per subject: RPC, domain types, transcript events, plugin manifest
  harness/src/
    index.ts          the HarnessProvider port and one Layer per provider
    modules/<provider>/   claude, codex, acp, scripted (replays a recorded transcript for tests)
      rules/          provider line → transcript events
      adapters/       the process and its stdio
    shared/
  ui/src/
    app/              window shell, layout, slot renderer
    modules/<subject>/
      rules/          pure
      atoms/          the subject's atoms fed by RPC streams, one Atom.fn per RPC mutation
      hooks/          what needs a mounted component
      adapters/       browser APIs and stores outside the RPC
      ui/
    core/             design system (`components/<component>/`, `theme/`), the RPC client service
  state/              atom families, optimistic writes, stream bridging (`@ivin/state`)
  plugin-api/         entry points `server.ts`, `ui.ts` and `editor.ts` (the host's CodeMirror): types + runtime shims (the only package plugins import, besides `@ivin/ui/plugin-testing` in their tests)
tools/                repo tooling: `lint-rules/` tests the ADR-0001 import rules of `.oxlintrc.json` and the UI style rules of `.oxlintrc.json` and `.stylelintrc.json`, `test-setup/` runs before every `node` test
plugins/<id>/         built-in plugins, same format as user plugins; `src/rules/`, `src/ui/` and `src/hooks/` beside the two halves when one has logic or a UI too big for `ui.tsx`
docs/
```

### Code layout

The subject comes before the layer: a package with logic has one module per term of the domain model, named the same in `contracts`, `server` and `ui`, and what a test of a file needs decides its layer (`rules/`, `usecases/`, `atoms/`, `hooks/`, `ui/`, `adapters/`). Oxlint enforces that pure code imports nothing impure and that orchestration imports no adapter. The server's modules import each other in one order ([ADR-0012](../adr/0012-server-modules-import-each-other-in-one-order.md)); every other direction is navigation. Packages too thin to have layers (`desktop`, `cli`, `contracts`, `state`, `plugin-api`) stay flat.

The rules per package are in [`docs/conventions/`](../conventions/README.md), the reasons in [ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md).

Tests sit beside the file they test, at three levels:

- **Rules**, called directly. Harness parsing runs on recorded provider output kept as fixtures.
- **Server**, through the `rpc/` handlers, with an in-memory SQLite and a scripted `HarnessProvider` that replays a recorded transcript. No test spawns a real agent.
- **App**, a few Playwright runs on the same scripted provider.

## Domain model

The terms are defined in [`GLOSSARY.md`](../../GLOSSARY.md). What the design adds to them:

- Transcript events are `user_message`, `assistant_text`, `thinking`, `tool_call`, `tool_result`, `approval_request`, `approval_decision`, `question_request`, `question_answer`, `request_unanswered`, `usage`, `status`, `error`, `interruption`, `working_folder`, `run_option`, `task_stop`… Each is written to SQLite as it streams, never re-read from the provider's files.
- Token deltas are not events: they go to the renderer and are never stored, and the finished block is stored once, under the id its streamed copy had.
- A harness reads the provider's own line (`raw`) while it normalises it; the stored event leaves it out.

Each module this list describes has its own file, covering its server and UI sides:

- [Session](session.md): pending messages, working folder and branch, title, run options, a deleted working folder, following the agent's folder, switching or fast-forwarding the checkout, archiving and deleting.
- [Worktree](worktree.md): reading worktrees through the `Git` port, the branch picker, removing merged worktrees.
- [Transcript](transcript.md): how plugins read transcript items, and why ivin owns the transcript.
- [Annotation](annotation.md): the shape, storage and kinds of annotations.
- [Review comment](review-comment.md): the shape and storage of the comments on diff lines.
- [Project](project.md): the open projects and tabs restored at launch.
- [Tab](tab.md): a tab's position, its sub-views and other views, and closing it.
- [Terminal](terminal.md): the shell, its output stream, its title, and what closes it.
- [File](file.md): file links in answers, reading, listing, watching, diffing, discarding and writing files, unsaved edits.

The server is the source of truth and persists to SQLite; the renderer holds a read model fed by RPC streams, in atoms that the plugin hooks wrap (see [UI state](#ui-state)). Plugin storage is a namespaced key-value store in the same database.

### UI state

The renderer is Effect end to end: each RPC stream from the server feeds an `Atom`, derived atoms compute views (sorted sessions, a session's PRs), and components read them with `@effect/atom-react` hooks (Suspense for async results). Plugin hooks (`useSession`, `useAnnotations`…) are thin wrappers over these atoms, and plugins may also define and read atoms of their own.

`effect/unstable/*` modules, reactivity included, can break in minor releases: pin Effect to an exact version and upgrade deliberately.

Why atoms rather than Zustand stores (T3 Code mixes both, Zustand for local UI state): one model for plugins to learn instead of two; server streams become atoms with no glue; per-entity atoms are released with their readers, where Zustand stores are global and live until cleaned by hand. The state layer sits behind `@ivin/state` (atom families, optimistic writes, stream bridging), so a swap would stay contained.

### Responsiveness

- **Normalised, fine-grained state.** A list atom holds ids; each session, message and tool call is its own atom in a family. Appending a message or streaming into one re-renders that row only.
- **Optimistic by default.** Sending, renaming, archiving, closing a tab or reordering updates the atom at once and reconciles with the server's answer; the server is local, so it rarely waits more than a frame.
- **Frame-batched streaming.** Token deltas are coalesced per animation frame before reaching atoms; finished Markdown blocks are memoised and only the open block is re-parsed (an unclosed code block too: a perf test shows that stays above the frame-rate threshold). Relative times share one clock that stops while the window is hidden, and a folded tool output is not in the page.
- **Lists drawn near the view only**: the sidebar and file trees are virtualised, and the transcript keeps every loaded row in the page with `content-visibility: auto` ([ADR-0026](../adr/0026-the-transcript-draws-every-loaded-row-and-the-browser-skips-those-away-from-the-view.md)); React Compiler for memoisation; transitions (`useTransition`, `useDeferredValue`) for heavy views such as diffs and search.
- **Perf tests**: stream a 10k-token answer and scroll a 2k-event transcript, failing below a frame-rate threshold.

Queries run in the server against SQLite and stream their results; the renderer never holds a client-side copy of whole collections. A client database such as TanStack DB (live queries over in-memory collections) would duplicate data the server already indexes and add a second reactive model next to atoms; reconsider only if cross-collection queries in the renderer become heavy.

## Performance and memory

Targets, not yet checked in CI: idle memory of all processes and cold start to first paint.

- **Transcripts are paged, not loaded.** The renderer holds a window of pages around the viewport, every row of them in the page, and asks the server for more. A user message's images are files in the `images` folder beside the database, one folder per session, with their numbers in an `images` table; the event references them by id and number, and a thumbnail loads its file through `ivin-image://` once it comes into view. When a session's last tab closes, its images are re-encoded as WebP, and the `images` row records the stored type the server reports to the window. The user deletes images from the settings page, all of them, those sent more than N days ago, or those of the sessions with no tab: their files go, their rows stay with `deleted_at` set, and every image reference marks them `deleted` ([ADR-0005](../adr/0005-sent-images-are-files-served-to-the-window-by-the-desktop-app.md)).
- **Atoms die with their readers.** No `keepAlive` by default; per-session atom families are released when no component reads them. The exception is the transcript of a session with a tab, in any open project: it stays fed while the tab is open, so switching tabs shows it at once, scrolled where it was left (at its new end if it was left at its end), and is released when the tab closes. While its tab is not on screen, a transcript left at its end keeps only its last page (50 items), so scrolling back through a long session does not hold every page for as long as the tab is open; one left scrolled back keeps what it has.
- **Stopping an agent stops its process group.** The harness starts each agent as the leader of its own group and signals the group (SIGTERM, then SIGKILL after the grace period), so the shells and dev servers it started stop too. A grandchild that starts its own group still escapes.
- **Everything long-lived is scoped.** Child processes, watchers, subscriptions and timers live in an Effect `Scope` (server) or in the plugin's `ctx` (plugins), closed with their session, tab or plugin.
- **Bounded streams.** Harness streams have bounded buffers with backpressure. Each watcher of a server feed (transcript items, sessions, annotations) has its own bounded buffer, filled only with what it watches and never making the writer wait. A watcher whose buffer overflowed drops it and gets the current state again, so a slow renderer drops to a snapshot instead of queuing events: for items the last page and the open tool calls and requests older than it, for sessions and annotations the removals it missed and then the current list.
- **Stored rows are checked.** Every row read from SQLite is decoded with its contract schema, and a field added since the row was stored takes the schema's default. A transcript event or item, or an annotation, that no longer matches is left out and logged once; a session whose stored messages or run options no longer match shows with them empty, and the log says so. A request never fails on one bad row.
- **SQLite writes with fewer syncs.** The database runs in WAL with `synchronous = NORMAL`, which can lose the last commits on a power cut but never corrupts the file, and reuses its prepared statements. An event, its item and the session's last activity time are written in one transaction.
- **Shared, paused polling.** Polling goes through one scheduler, `ctx.poll` for plugins: deduplicated per key and paused while the window is hidden. A plugin stops polling what can no longer change, such as a merged PR.
- **Lazy plugins.** Every UI half is imported when the window starts, and its `activate` registers everything the plugin contributes right away. A plugin's heavy code (a panel, an overlay, a theme) sits in other files, loaded with `import()` from a slot component when the slot first renders; the host shows its loading indicator meanwhile. A user plugin is bundled with code splitting, and the desktop app serves the chunks beside the entry file. Loading the server half on demand is planned: it would load when the half first receives an event or runs a command, unless the plugin declares `"activation": "startup"`.
- **One renderer.** No extra `BrowserWindow` per tab, and a `WebContentsView` only for a web page that is open, closed 5 seconds after its view; the renderer is one bundle at startup. The file view, the diff view, the settings screen, CodeMirror (with its languages), the less used icons and the heavy parts of plugins load on first use.
- **Leak test.** A packaged-app test opens a session, switches tabs and closes it 10 times, and fails if one agent process is not left at the end of every round. For the first 5 rounds it reloads the window after each, and fails if the app's open files (`lsof`) grew past a threshold after the first 2. The last 5 rounds do not reload, and fail if the window's heap, after a forced GC, grew past a threshold after the first 2. It does not measure the server's heap, nor reload plugins.

## Harness layer

Each provider implements one Effect service:

```ts
interface HarnessProvider {
  readonly id: "claude" | "codex" | "acp" | "scripted"
  readonly start: (input: StartInput) => Effect<HarnessRun, HarnessError, Scope>
  readonly toolKind: (name: string) => ToolKind
  // One prompt to a small model, outside any session; null when the harness has none.
  readonly completeText: ((prompt: string) => Effect<string, HarnessError>) | null
  // The agent commands the harness runs in a folder with these extra directories; null when it has none.
  readonly listCommands:
    | ((cwd: string, extraDirectories: ReadonlyArray<string>) => Effect<ReadonlyArray<AgentCommand>, HarnessError>)
    | null
}
interface HarnessRun {
  readonly events: Stream<HarnessEvent | HarnessDelta, HarnessError>
  readonly send: (message: UserMessage) => Effect<void, HarnessError>
  // An approval's allow or deny, or the answers to the agent's questions (null declines them).
  readonly respond: (answer: ApprovalDecision | QuestionAnswers) => Effect<void, HarnessError>
  readonly interrupt: Effect<void>
}
```

- Claude: `-p --output-format stream-json --input-format stream-json --verbose --include-partial-messages --thinking-display summarized --model <model> --effort <effort> --permission-mode <mode>`, approvals over stdio. Its `AskUserQuestion` tool reaches ivin as an approval request, which the harness turns into a `question_request`; the answers go back as that tool's input, each question's labels joined by ", ". Without `--thinking-display summarized`, thinking arrives empty. Codex: `app-server` JSON-RPC. ACP: one generic client for Cursor, Devin, Grok, Hermes and others.
- Reference implementations: T3 Code's provider layer and MonoCode's `src/integrations/harness`. Both are read before writing a provider, for the protocol details and edge cases they already solved (flags, message shapes, approval flow, resume, interrupts). Code is copied or adapted where it fits ivin's interfaces, with attribution; neither is a dependency, and nothing requires matching their structure or their Effect version.
- The server picks the provider from `IVIN_HARNESS`, `claude` when unset; tests and the CI smoke run set it to `scripted`, which replays a recorded transcript and never spawns an agent. `scripted-approval` replays the same transcript, then a turn that waits for an approval, and `scripted-question` the same with a turn that asks two questions. `scripted-shot`, which `pnpm --filter @ivin/desktop shot` uses, adds a turn of several tool calls and a Markdown answer, the question turn, and a turn that streams its answer around an approval, between the two. An unpackaged main process loads the renderer from `packages/ui/dist`.
- With `IVIN_BACKGROUND=1` the desktop app opens out of sight: no Dock icon on macOS, and its window is never shown but keeps rendering. The e2e launch helper and `shot` set it.
- **Data folders.** The installed app keeps its database, sent images and `ivin` command in Electron's `userData` folder (`~/Library/Application Support/@ivin/desktop`) and its files in `~/.ivin`. A build that is not packaged (`pnpm dev`) uses `<appData>/ivin-dev` and `~/.ivin-dev` instead and starts empty, so an agent that runs `pnpm dev` never touches the user's sessions. `--user-data-dir` overrides the first, `IVIN_HOME` the second.
- **Dev build mark.** A build that is not packaged is named "ivin Dev" (`app.setName`), carries a "DEV" Dock badge on macOS, and passes its window the `--ivin-dev-build` argument, which the preload exposes as `window.ivin.devBuild` for the sidebar's "Dev build" pill.
- **Application menu.** Main replaces Electron's default menu with the app, Edit, View and Window menus, without Close, so ⌘W reaches the window's `tab.close` keybinding; ⌘Q and the window's close button still quit and close.
- **One app per data folder.** Main takes Electron's single-instance lock, which is per `userData` folder. A second launch on the same folder quits and brings the open window to the front (not under `IVIN_BACKGROUND`). Two `pnpm dev` from two worktrees are not supported.
- **Restarting the server.** Main starts the server in `startServer()`, and the server tells main it is ready once its database is open. When the process exits on its own, main tells the window (`ivin:server:state`: restarting) and starts it again, at most 3 times in a minute; a server that stops before it was ready, or a fourth stop in a minute, makes main give up (state gave-up, with the log's path) until the user presses Restart. The window ends its requests in flight with an error, and when the server is back it opens a new port: it is not reloaded, because drafts and unsaved edits live in its memory. The new server sets the sessions that were working to idle. A server that cannot start writes why to `~/.ivin/logs/ivin.log`. When its database stops it (the file cannot be opened, a migration failed, or the file comes from a newer ivin), it first tells main (`database-failed`, with the error), and the gave-up state carries that error for the window to show; only a file that cannot be opened offers "Move it aside and start fresh", which renames it and its `-wal`/`-shm` files to `ivin.db.corrupt-<date>` and starts the server on a new database. Before running pending migrations the server copies the database with `VACUUM INTO` to `ivin.db.before-v<N>` (N the version it migrates from), keeping only the latest copy. When the window reloads or closes, the server stops the RPC server of its old port, which ends its streams and closes their watchers.
- **Opening files with the system.** `ivin:open-path` opens a file only when its extension is in `isSafeToOpenWithSystem` (`@ivin/contracts/safe-file`: images, pdf, common audio and video, office documents and plain text; not html or svg) and no execute bit is set on it; the file tab's menu uses the same list for "Open with default app" (it cannot know the bit, so a script named `.png` with the bit shows the item and is refused). See [ADR-0015](../adr/0015-the-file-view-reads-a-file-outside-the-working-folder-read-only-when-the-user-opens-it.md).
- **Updating the app.** Main checks GitHub's releases (`IVIN_UPDATE_URL` replaces `https://api.github.com/repos/pchmn-labs/ivin/releases` in tests) at launch and every hour, unless `updates.automaticCheck` is false in `settings.json`, which main reads before each check; the Check for updates command (`update.check`) and the Check for updates button of the settings page's Updates section run one whatever the setting says. Only a packaged macOS arm64 build does it; any other build tells the window `unavailable`, and a check there sends no request. With `updates.beta` off, main reads the latest stable release (`/releases/latest`, which leaves out pre-releases); with it on, the newest of the last 30 releases, beta or stable, in semver order. A 404, as before the first stable release, means no update. Left out of the file, `updates.beta` is on when `app.getVersion()` is a beta (`defaultSettingsFor` in `contracts`, which the server gets through `SettingDefaults`). When the release is newer than `app.getVersion()` and its `manifest.json` (see [ADR-0013](../adr/0013-releases-are-unsigned-and-published-by-a-workflow-started-by-hand.md)) names a zip the release has, main checks that the app's folder is writable, downloads the zip with Node's `fetch` (never a path that adds a quarantine attribute, which is why macOS lets the app run with no Developer ID signature), compares its size and SHA-512 with the manifest's, unpacks it into `userData/updates` and tells the window (`ivin:update:state`: idle, checking, downloading with a percentage, ready, or failed as network, fingerprint or notWritable). A zip that does not match is deleted. The app replaces itself when it quits: a detached `/bin/sh` waits for the process to exit, moves the bundle aside, moves the new one in (and back if that fails), and, when the user clicked Restart to update, starts the new app with the old one's arguments. Quitting by hand replaces the bundle and does not relaunch. The app never restarts on its own, and stops the server and its agents as any quit does; they resume with the next message.
- Every spawned agent gets `IVIN_SESSION_ID` and `IVIN_SOCKET` in its environment, and the folder holding `ivin` first on its `PATH`, so `ivin` commands run by the agent reach this app and apply to its own session with no argument. Main sets `IVIN_SOCKET` and `PATH` on the server process, and the agents inherit them. An app opened from the Dock gets a bare `PATH` (`/usr/bin:/bin:/usr/sbin:/sbin`), so the server reads the `PATH` of the user's login shell (`$SHELL -ilc`, 5 s at most) in the background and puts its folders before the app's own, except the app's folders that come before the first folder both list (the `ivin` folder, a test's fake agent, a folder the launching terminal added), which stay first; when that read fails, the app's `PATH` stays and the log says so. The server answers RPCs at once while it reads: only git commands, agent processes (runs, the model list, titles, and `server.doctor`'s agent lookup) and the plugin host process, which runs the plugins' `ctx.exec`, wait for the read, and installing the `ivin` command reuses its result. The scripted harnesses spawn no agent and skip the read.
- Plugins can amend a spawn (`harness.beforeSpawn`: extra args, env, MCP servers, appended system prompt) and observe every event (`transcript.onEvent`).
- `transcript.onEvent` is an observer: events are forwarded to the plugin host after they are persisted, and a slow plugin only delays itself.
- `harness.beforeSpawn` is on the spawn's critical path, so its rules are explicit. Hooks run in plugin load order; each returns a patch that is merged (env and args append, a later plugin wins on the same env key). A hook that throws or exceeds 2 s is skipped, the spawn goes on, and the session shows a warning naming the plugin.

## Plugin system

### On disk

```
<plugins dir>/prs/
  package.json   the manifest is its `ivin` key
  tsconfig.json  generated by `ivin plugin new`, resolves `@ivin/plugin-api` to the app's types
  README.md      what it does, for the next agent that edits it
  src/
    server.ts    optional, runs in the plugin host process
    ui.tsx       optional, runs in the renderer: activate(ctx) only, its entry
    ui/          optional, one component per file
    hooks/       optional, one use-<name>.ts hook per file
    rules/       optional, the plugin's pure logic
```

```json
{
  "name": "ivin-plugin-prs",
  "version": "0.1.0",
  "peerDependencies": { "@ivin/plugin-api": "^0" },
  "ivin": {
    "id": "prs",
    "name": "Session PRs",
    "server": "src/server.ts",
    "ui": "src/ui.tsx",
    "settings": {
      "foldThreshold": {
        "type": "number",
        "default": 2,
        "title": "Fold after",
        "description": "Pull requests listed before the rest fold."
      }
    }
  }
}
```

`ivin.views` declares the plugin's views, each with a `title`, an `icon` (an icon name), its `placements` (a non-empty list among `subView`, `sheet` and `dialog` for a session's view, or among `page` and `window` for a view outside any session, never both kinds), its `defaultPlacement` (one of them) and `restore` (default `true`: a sub-view or a `page` tab is opened again after a relaunch). A manifest whose default placement is not among the placements, that mixes the two kinds, or that is malformed in any other way, is refused like any invalid manifest. For each view with more than one placement the app adds a setting `<plugin id>.<view>.placement` (a string among the placements, defaulting to `defaultPlacement`), which shows in the Views section of the settings page; it is stored nested in `settings.json` (`{ "files": { "file": { "placement": "sheet" } } }`). The server sends each compiled user plugin's views with `plugin.list`; the built-in plugins' come from their `package.json`.

`ivin.settings` declares the plugin's settings, each with a `type` (`boolean`, `number` or `string`, a `string` optionally with `values`, the list it may take), a `default` of that type (one of `values` when they are given), a `title` and a `description`. Manifest settings are stored in `settings.json` as `<plugin id>.<key>`, read and written with `ivin settings` and `setting.get` and `setting.set`, and streamed by `setting.watch` as `pluginSettings`: each one with its manifest fields, its value (the file's, else the default) and `ignored`, true when the file holds a value of the wrong type or outside `values`, which the default replaces and the settings page says next to the setting. A manifest whose settings are malformed is refused like any invalid manifest (`ivin plugin logs <id>` gives the reason) and declares nothing. The server reads the manifests of the built-in plugins from their `package.json` (`plugin/rules/builtin-packages.ts`) and of the user plugins from `~/.ivin/plugins/`; a user plugin with a built-in plugin's id replaces its settings too, and an id that names a section of the app's own settings declares none. The declarations are read again whenever a window subscribes to `setting.watch` and whenever a setting is read or written. A server half reads them with `ctx.settings.get(key)` and `ctx.settings.onChange(handler)`.

`ivin.settingsSection` names the section of the settings page that shows the plugin's manifest settings and its `settings.section` contribution (`sessions`, `appearance`, `files`, `views`, `storage`, `updates` or `commandLine`), so they sit in the app's own section instead of an entry of the plugin's own under Plugins. It is a string, and the app reads it from the plugin's UI half, so a plugin with no UI half has its own entry. A name that is not one of these sections leaves the plugin its own entry and `ivin plugin logs <id>` says so. A view's placement setting always shows in Views, whatever the plugin names. `ivin.icon` is an icon name for the plugin's own entry under Plugins; a name the window does not know, or none, gives the puzzle-piece icon. The page lists the app's sections under "App", then Installed (from `plugin.status`; a plugin in quarantine carries an "In quarantine" tag after its name, and its row says why when opened), Trust and one entry per plugin with settings of its own under "Plugins".

`ivin.ui` and `ivin.server` name the entry file of each half, relative to the plugin's folder; a plugin names at least one. A server half exports `activate` made with `defineServer` from `@ivin/plugin-api/server`.

`ivin.id` is the plugin's id, which prefixes its commands and contributions; the rest of the file keeps its npm meaning, so the version is the top-level `version`. A built-in plugin has `"private": true`.

Plugin directories, loaded in this order (a later one with the same `id` overrides an earlier one):

1. built-in: `plugins/` in the app bundle;
2. user: `~/.ivin/plugins/`;
3. project: `<repo>/.ivin/plugins/` (gated by a trust prompt, see below).

### Project plugin trust

A project plugin lives inside the agent's working directory, so an agent allowed to edit files, or a `git pull`, could otherwise turn a file write into code execution outside the harness's permission system. Trust is therefore given to a **content hash** of the plugin directory, not to the repo, and only for plugins of a [trusted project](../adr/0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md): any change leaves the previous trusted version running and asks again, showing the diff. An agent iterating on a plugin without a prompt per edit works in `~/.ivin/plugins/`, which is outside its working directory and so behind an approval. A project can have **full trust** instead, which runs each change at once and lists it without blocking; a change to the manifest's permissions still asks. Reasons: [ADR-0019](../adr/0019-a-project-plugin-runs-only-content-the-user-trusted-unless-the-project-has-full-trust.md).

- **State.** SQLite holds, per project and plugin id, the trusted hash (`project_plugin_trust`), the project's full trust (`project_plugin_full_trust`) and the changes that ran under full trust (`project_plugin_changes`). A copy of each trusted version's files is kept in `~/.ivin/cache/plugin-trust/<hash>/`.
- **What runs.** Never trusted: it does not run. The files on disk match the trusted hash: they run. They differ: the copy of the trusted version runs and `plugin.projectPlugins` reports the plugin as changed, with its files (A, M, D) and a unified diff. Under full trust the files on disk run and the change is recorded. The hash is the compile cache's, without the compile version.
- **Where.** `plugin/usecases/project-plugins.ts` reconciles each trusted project's `.ivin/plugins/` and gives every consumer (the window's list, the plugin host, status, reload) the folders to run; a project plugin whose id is a built-in or user plugin's is refused, under any trust level, before trust is decided: it does not run, and `plugin.status` lists it with a `refusal` (`Uses the id of the built-in plugin "github"`). Two trusted projects declaring one id is allowed (two worktrees of a repository); the later one wins. The window loads them for every trusted project, not only the open one.
- **Asking.** The window shows an action sheet above the composer for the open project's plugin that waits ("Trust this version", "Trust all changes", "Review"), a neutral sheet for a change that ran under full trust, and a Plugins page in the settings with each project's full trust switch, its waiting plugins and its recent changes. `plugin.trust` takes the hash the user saw and fails with `PluginContentChanged` when the files changed since.

### Loading

- The server compiles `server.ts` and `ui.tsx` with Rolldown on load (cached by content hash in `~/.ivin/cache/plugins`), and hands the server bundle to the plugin host.
- `react`, `react-dom` and `@ivin/plugin-api` (with its subpaths) are externals provided by the host (import map in the renderer, module aliases in the plugin host), so there is exactly one React instance.
- Each half exports `activate(ctx)`; everything it registers through `ctx` is disposed automatically on deactivate. `ctx.signal` (an `AbortSignal`), `ctx.setInterval` and `ctx.exec` cover timers and child processes; what a plugin starts outside `ctx` lives until the next plugin host restart.
- Every `ctx` call in a server half crosses a process boundary, so the whole server API is asynchronous.
- **Hot reload**: a watcher on each plugin directory recompiles on change, deactivates the old version, then imports the new one with a hash in its URL. Reload takes well under a second, so an agent can edit, reload and look in one loop. Old module versions stay in the ESM cache; a group's worker is replaced when idle once enough have piled up.
- Rolldown doesn't type-check. `ivin plugin check <id>` runs the type checker against the plugin's `tsconfig.json`, and a reload reports type errors in `ivin plugin logs` without blocking the load.
- **How reload runs.** `plugin/adapters/plugin-folder-changes.ts` watches `~/.ivin/plugins/` (to see a folder appear or go) and each plugin's folder, a link followed, ignoring `node_modules` and dot folders, and sends a folder's name once its files have been quiet for 100 ms. The server turns each name into a reload request on the `PluginReloads` bus (`plugin/usecases/watch-plugin-folders.ts`); `ivin plugin reload <id>` (`plugin.reload`) sends the same request, forced, and waits until the plugin host has answered. Two subscribers read it. `plugin.list` stays open after its first listing and sends a plugin again when its UI half compiled to a new bundle: the window replaces that plugin's entry, deactivates the old version, which removes its contributions from their slots, then activates the new one, with no window reload, so open tabs and drafts stay. A reload whose compile fails is logged and sends nothing: the running version stays. The plugin host runner (`run-plugin-host.ts`) compiles the server half and, when the compiled file differs from the running one (or the request is forced), calls `pluginHost.deactivate`, which aborts `ctx.signal`, then `pluginHost.activate` with the new file; a half that was failed or disabled gets another chance. With no server half running the host is not started: the first reload that brings one starts it. After 50 reloads in one group's worker, and no request waiting, the runner replaces that worker (`pluginHost.restartGroup`); the next one activates the current file of each plugin of the group. A reload also runs the type check in a worker thread and writes each error to the plugin's log as `type error: …`.

- <a id="quarantine"></a>**Quarantine.** A user or project plugin runs alone in a worker of its own, `quarantine:<plugin id>`, when its files changed in the last 10 minutes (a reload request, from the folder watch or `ivin plugin reload`, even when the compiled file is the same) or when it blocked or stopped the `shared` worker, which moves it there instead of disabling it. One that blocks or stops its quarantine worker is disabled, as before. After 10 minutes with no change and no block it is deactivated, its worker stops, and it is activated again in `shared`, losing what it held in memory as on a reload; a save while it waits starts the 10 minutes over. The table is kept per plugin id in the server's memory, so a server restart forgets it, and the built-in plugins never enter it. `plugin.status` and `ivin plugin list` give a plugin in quarantine the group `quarantine:<id>`. Its duration is `PluginHostTimings.quarantineFor`, which tests shorten.
- **How the check runs.** `ivin plugin check <id>` (`plugin.check`) reads the plugin's `tsconfig.json` and checks it with the TypeScript compiler that ships in the app's `plugin-tools` folder (the 5.x JavaScript compiler, in a worker thread so the server stays answering; main names the folder to the server with `--plugin-tools`), with `paths` for `@ivin/plugin-api/*`, `react`, `react/jsx-runtime` and `react-dom` replaced by the app's own, wherever the app sits now. The app's types ship in `plugin-tools/plugin-types/`: the plugin API's sources and the packages they import, in a `modules` folder that `paths` maps, since the packager drops `node_modules` folders. A plugin with no `tsconfig.json` has no check, and a reload skips it. `ivin plugin new <id>` (`plugin.create`) writes `package.json`, `tsconfig.json`, `README.md`, `src/ui.tsx` (a line at the bottom of the sidebar) and `src/server.ts` (two log lines), and its folder is then loaded by the watcher.
- **Built-in plugins** load like user plugins. The server's build (`apps/server/scripts/build-builtin-plugins.ts`) compiles each folder of `plugins/` with the same compiler into `apps/server/dist/builtin-plugins/` (bundles named by their hash, and an `index.json` holding each manifest and its bundles), which the packaged app ships in `Resources/builtin-plugins`, so nothing compiles at launch and nothing needs the network. Main passes the folder as `--builtin-plugins`. `plugin.listBuiltin` gives the window their UI bundles at once, it imports them from `ivin-plugin-bundle://builtin/<file>` and shows the app once they are all active; the plugin host runs their server halves first, in load order. A user plugin with a built-in plugin's id replaces it as a whole.
- **What exists so far** of that path: the UI halves of user plugins (`~/.ivin/plugins/`). When the window starts, `plugin.list` has the server compile each one with Rolldown into `~/.ivin/cache/plugins/<hash of the plugin's files>.js`; the desktop app serves that folder as `ivin-plugin-bundle://cache/<file>`, and the window imports the bundle and activates it beside the built-in plugins, replacing the built-in plugin with the same `id` only once its `activate` returns; if it throws, the built-in stays. A host module resolves to a CommonJS module that reads the window's instance from `globalThis.__ivinHostModules`, so a bundle holds no copy of React, nor does any dependency's import of it. A plugin's `dependencies` are installed first, from its `pnpm-lock.yaml`, by the pnpm ivin ships, into `~/.ivin/cache/plugins/deps/` ([ADR-0008](../adr/0008-plugin-dependencies-are-installed-by-the-pnpm-ivin-ships.md)); `ivin plugin lock <id>` writes that lockfile. Any other package import fails the compile, and `plugin.list` streams each plugin as soon as it is ready, so an install never holds up the others. A failed manifest, compile, import or activation is written to `~/.ivin/logs/plugins/<id>.log`, read by `ivin plugin logs <id>`. The server half is compiled the same way for Node (`.mjs`, Node's own modules left external, `@ivin/plugin-api/server` read from the host's copy) and imported by the plugin host with its hash in the file name. The server runs the host (`plugin/usecases/run-plugin-host.ts`): it activates each server half in order, naming its group from the plugin's origin, and pings each group every second (the host's main thread answers only when the group's worker does). When a group's ping goes unanswered for five seconds, or its worker ends by itself (`pluginHost.stopped`), the server has the host end the worker (`pluginHost.restartGroup`) and activates the group's other plugins again in a new worker; the other groups keep running. The plugin that held the worker is moved to quarantine when the worker was `shared`, and otherwise logged `Disabled for blocking` (or `for stopping`) and disabled. A worker that has not stopped three seconds after being asked (a synchronous native call, such as a `node:sqlite` query, cannot be interrupted) gets the whole host process killed and started again. Before each synchronous run of a plugin's code (its `activate`, a dispatch, and every callback or continuation of a timer, promise or `ctx.exec` it started, tracked with `async_hooks`), the worker writes the plugin's id to a `SharedArrayBuffer` of its own and clears it after; the main thread reads it (`pluginHost.culprit`) when the ping fails, and when the worker ends by itself (a `process.exit`, which in a worker ends the worker only) reports it with the worker's end. A plugin awaiting a slow `ctx.exec` leaves the worker answering and is not blamed. When no plugin's code holds the worker (a block outside any plugin callback), nobody is disabled and the log says so. A half whose `activate` throws is marked failed and logged once; a throw or rejection after `activate` is logged against the plugin and the host goes on. `ivin plugin list` and `plugin.status` show each plugin's origin (builtin, user or project), each half as active, failed, disabled or none, and each server half's group, for the built-in plugins too. Every `ctx` call of a server half is an RPC from the host to the server (`pluginHost.calls`, answered by `pluginHost.reply`), and the server tells the host what happened or asks of it with `pluginHost.dispatch`: `transcript.onEvent`, the `sessions` and `tabs` events ([session](session.md), [tab](tab.md)) (events are published after they are stored), `annotations` (in the plugin's own namespace, and refusing another's), `storage` (the `plugin_storage` table; `ctx.dataDir` is no call, a string the host passes with the activation: the worker creates the folder with mode 0700 before `activate`, a reload, update or relaunch keeps it, and the server deletes it when the folder of a user plugin is removed, never for a project plugin, whose folder also goes with a branch switch), `commands.register` and `commands.run` (`plugin.run`, which `ivin run` calls), `settings`, `harness.beforeSpawn` (merged in load order, skipped after 2 s or a throw, with a warning in the session's transcript), `exec` (killed when the plugin deactivates or the host restarts), `fetch` (made by the server, see the permissions below), `setInterval` (cleared on deactivate) and `poll`. The server runs one function per `poll` key across plugins, and the window reports whether it is visible (`plugin.setWindowVisible`) so that nothing runs while it is hidden. `ctx.signal` is aborted on deactivate, and everything registered through `ctx` is disposed there. a reload or removal also forgets what the plugin registered on the server. Rolldown's native binding and pnpm ship beside the server bundle, outside the asar archive.

### Error isolation

What is contained, and by what:

| Failure | Containment |
|---|---|
| Server half throws, or rejects a promise | caught in the plugin host, logged against the plugin, handler skipped |
| Server half loops or blocks | its group's worker misses the server's heartbeat; the server replaces that worker and moves the plugin whose handler was running to quarantine when it was in `shared`, or disables it otherwise. The other groups' plugins keep running |
| Server half calls `process.exit` or crashes its worker | same replacement of its group's worker, with the same blame. A stop with no plugin to blame is replaced after 1 s, then 2 s, doubling up to 60 s (back to 1 s once the worker has stayed up 60 s), and never gives up |
| Server half holds its worker in a synchronous native call | the worker cannot be stopped: after 3 s the server kills the whole host and starts it again, with the plugin moved to quarantine, or disabled when it was already there |
| Server half crashes the host process (a native crash) | the server starts the host again with the same delays; sessions and agents are untouched, they live in the server |
| Server half's `activate` never settles | after 15 s it is deactivated, marked failed (`Did not finish activating within 15 s`) and disabled; the plugins after it activate and queued reloads run |
| A command or `ctx.fetch` never answers | the call fails after 60 s; the plugin stays active |
| Plugin fails to activate | marked failed and logged once; a user plugin that replaces a built-in leaves the built-in active, and stays off until its bundle changes or the window reloads |
| UI contribution throws while rendering | its own error boundary shows "plugin `prs` failed — see `ivin plugin logs prs`" in place of the slot, and the error is written to the plugin's log |
| UI editor extension is invalid, or a file icon function throws | the extension is checked once with `EditorState.create` when the plugin adds it, and each icon function is wrapped; the faulty one is turned off and reported to the plugin's log, and files open and icons draw without it |
| Core UI throws while rendering | a boundary inside `RegistryProvider` shows the window's failure message with Retry and Reload window; Retry keeps every atom, so drafts and unsaved edits stay. A boundary around the session and file area, reset on a tab switch, shows the same message there while the sidebar keeps working. Both write the error to `ivin logs` |
| UI contribution throws in an event handler or async code | caught by a window-level handler: an error from a user plugin's bundle (found by its bundle URL) or from a plugin's command (a built-in plugin's too) is written to that plugin's log and the plugin stays on; any other error goes to `ivin logs` |
| UI contribution blocks or loops the renderer | not containable in-process. Main sees the window unresponsive, reloads it with the plugins activated or reloaded last disabled, and says which |

**Safe mode** is the recovery of last resort. Main records each launch in `~/.ivin/launch.json` (`startedAt`, `settled`, `quit`): the window reports it settled once its plugins are active and none has activated for three seconds, and a clean quit marks it quit. A launch that finds a record neither settled nor quit starts in safe mode, and so does the app started with `--safe` (which wins for the message). In safe mode main passes `--safe` to the server, which loads only the built-in plugins and ignores the disabled list, and the window says so until the user dismisses it. The next launch is normal once a safe launch settles.

When the window stops answering, main works out which plugins to blame from the activations the window reports (`activating`, `activated`): those that never finished activating, else those activated or reloaded in the 10 s before, else none. It adds them to `~/.ivin/disabled-plugins.json`, reloads the window (at most three times a minute) and the window says which plugins it came back without.

`ivin plugin disable <id>` and `ivin plugin enable <id>` (`plugin.setEnabled`) write the same file, a JSON array of ids read fresh at each listing. The plugin host writes to it too when it disables a plugin (blocking, crashing, an `activate` past its time limit), so the plugin stays off after a server restart or a change to its files, until the user enables it. A disabled plugin loads neither half, is removed from the running window and plugin host, and shows as disabled in `ivin plugin list`; the CLI talks to the server, so it works with the window unusable.

`console` output and errors are captured per plugin and readable through `ivin plugin logs <id>`, so the agent that wrote the plugin can debug it.

No sandbox in v1: plugins are local code chosen by the user, as in VS Code or Obsidian. The plugin host isolates failures. What is enforced is `ctx`: a plugin's `ctx.exec`, `ctx.harness.beforeSpawn` and `ctx.fetch` run only when its manifest declares them. What is not: a server half is Node code and can import `node:child_process`, `node:fs` or `node:net` and do what the user can; a UI half shares the renderer with the app, whose Content Security Policy (`default-src 'self'` in `packages/ui/index.html`) refuses its own `fetch` to another origin. `ctx.commands.run` runs another plugin's command with that plugin's permissions.

A manifest's `permissions` list the `ctx` calls a plugin may make, and ivin refuses the others; they never limit the plugin's code ([ADR-0011](../adr/0011-a-plugin-declares-the-harness-exec-and-fetch-calls-it-makes.md)). The manifest is read in `plugin/rules/manifest.ts`, and `permits` in `plugin/rules/permissions.ts` is the one check, keyed by `ctx` member. `checkPluginCall` (`plugin/usecases/check-plugin-call.ts`) runs it for each call, writes a refusal to the plugin's log and fails the call with the missing permission. The plugin host asks it before `ctx.exec` and `ctx.harness.beforeSpawn`; a refused `beforeSpawn` registers nothing and leaves `activate` running. `ctx.fetch`, in both halves, sends the request to the server (`fetch` from the host, `plugin.fetch` from the window, which reads the permissions the server recorded when it sent that UI half to the window), which makes it with `redirect: "manual"` and checks the host before each hop, dropping `Authorization` and `Cookie` when the origin changes. The trust prompt of a project plugin lists the permissions in words (`plugin/rules/permission-words.ts` in the UI), a `"*"` first. A built-in plugin declares only what it uses: `github` declares `exec` and `harness`.

### Server API (`server.ts`)

```ts
import type { ServerPlugin } from "@ivin/plugin-api/server"

export const activate: ServerPlugin = (ctx) => {
  ctx.transcript.onEvent((session, event) => { /* every normalised event */ })
  ctx.sessions.onCreated((session) => {})
  ctx.sessions.onStarted((session) => {})                     // its first user message is stored, along with that write's onChanged
  ctx.sessions.onArchived((session) => {}) / ctx.sessions.onRestored((session) => {})
  ctx.sessions.onDeleted((sessionId) => {})
  ctx.sessions.onChanged((session, previous) => {})           // after a stored change: branch, title, status…; not for an archive, restore or delete
  ctx.tabs.onOpened((tab) => {}) / ctx.tabs.onClosed((tab) => {})   // { projectPath, sessionId } or { projectPath, view, params }
  await ctx.sessions.list() / await ctx.sessions.get(id)      // open sessions of every project; get gives undefined for an unknown or archived one
  await ctx.annotations.add(sessionId, { kind: "pr", data })
  await ctx.storage.get(key) / await ctx.storage.set(key, value)
  ctx.dataDir                                                 // absolute path of the plugin's own folder, `<ivin home>/data/<id>/`, for files or its own SQLite database
  ctx.harness.beforeSpawn(async (spawn) => ({ env: { FOO: "1" } }))
  ctx.commands.register("prs.refresh", async (args) => {})   // also exposed as `ivin run prs.refresh`
  await ctx.commands.run("github.refresh", args)             // another plugin's command, with its result
  await ctx.annotations.listAll(target, "pr")                 // every namespace's annotations, read only; `list` reads the plugin's own
  await ctx.exec("gh", ["pr", "view", url, "--json", "state"], { cwd, env, timeout })   // `env` is added for this run; a run over `timeout` (30 s by default) is killed and rejects
  await ctx.fetch("https://api.github.com/repos/o/r/pulls")  // also in the UI half; made by the server
  await ctx.settings.get("foldThreshold")
  const stop = ctx.poll(`pr:${url}`, refresh, { every: 60_000 })   // one run per key, paused while the window is hidden, run at once when it shows again after 15 s; `stop()` ends it for this plugin
  ctx.setInterval(tick, 60_000)                              // cleared on deactivate
}
```

### UI API (`ui.tsx`)

Plugins contribute React components to named **slots**. A slot receives typed props and renders every contribution in `order`; a contribution can declare `replaces` to take over a built-in one (e.g. a custom renderer for `Bash` tool calls). When several plugins replace the same contribution, the replaced contribution stays hidden and every plugin that replaces it renders, in `order`; ivin picks none.

A contribution is named `<plugin id>/<name>` (`name` defaults to the slot name), and `replaces` holds that id. A `transcript.toolCall` contribution declares the tool it renders with `tool: "Bash"`, and one without `tool` matches every tool. Every matching contribution renders unless another shown one replaces it, so a `Bash` renderer sets `replaces: "tool-calls/default"`. Thinking has no slot: it goes through `transcript.message`. The host passes the hooks to `@ivin/plugin-api` through a provider (`UiHostProvider`), implemented over the UI's atoms, so the package never imports the UI. Which parts of the window are the app's frame and which are contributions is in [ADR-0009](../adr/0009-the-window-frame-stays-in-the-app-and-its-features-are-plugins.md).

Transcript slots render once per loaded item, all of them kept in the page, so they receive transcript items, not raw events, and must stay cheap.

| Slot | Props | Used for |
|---|---|---|
| `transcript.message` | item, session id | custom message rendering, skill highlights |
| `transcript.toolCall` | tool call item (call, result, status), session id; matched by tool name | expandable commands, logs pill, subagent details |
| `transcript.turnEnd` | session id, the turn's tool calls; shown under the answer of a finished turn that was neither stopped nor failed | the changed-files card (built in, `tool-calls/changed-files`) |
| `transcript.inline` | markdown node | inline code links, issue mentions |
| `transcript.approval` | approval item (tool, input, decision), session id | allow or deny a tool the agent asks to run |
| `transcript.question` | question item (questions, status, answers), session id | the questions the agent asked and the answers given |
| `transcript.markCard` | session id, the turn (its user message's `id` and `position`, and `end`, the next turn's position or null) | under the question's bubble in the card of a turn's mark; while a contribution renders something, the card leaves out the start of the answer: the turn's other pins (built in, `pins/mark-card`) |
| `session.composer` | session id; mounted again for each session | the composer under the transcript (built in, `composer/composer`), which renders `composer.above` and `composer.status` itself |
| `composer.status` | session id | tokens, cost, branch PR |
| `composer.above` | session, `isEmptyComposer(target)` (lets a sheet take keys from the empty composer) | approval sheet (built in, `approvals/sheet`), question sheet (built in, `questions/sheet`), queued messages, detail sheets; an attention sheet squares the composer's top corners and dashes its top border |
| `composer.suggest` | trigger char, query | `#` issues, `@../` paths, `/` commands |
| `session.badge` | session | after the title on the session's sidebar row and on its tab: the status tile of the lead subject pull request, else of the subject issue (built in, `work-items/badge`) |
| `session.card` | session | a section of the card a hover on the session's row or tab opens (the host's `SessionCardTrigger`, one card per place that slides between triggers); the host draws the session's summary at the card's top and the sections under it: the subject issues and pull requests, then the related ones (built in, `work-items/card`); `github/refreshOnCardOpen` renders nothing and refreshes the session's pull requests and issues |
| `sidebar.section` | — | Inactive sessions, custom sections; rendered by the Sessions panel under the selected project's sessions |
| `sidebar.bottom` | — | Working panel; a panel across the bottom of the sidebar card, under the rail and the sessions, that the user resizes |
| `sidebar.panel` | — | a tab of the sidebar's list column, named by the contribution's `title`, with its `badge` component after the name: Sessions (built in, `sessions/panel`, first by its `order` of -1), Files (built in, `files/panel`), Changes (built in, `changes/panel`, its count as the badge). The tab the user picked is kept by contribution id; a picked panel that another replaces shows its replacement, and one that is gone shows the first tab |
| `window.overlay` | — | mounted once in the window while a project is open, for a popup a command opens: Go to file (built in, `files/goToFile`); `github/refreshOnFocus` renders nothing and refreshes the pull requests when the window takes the focus |
| `tab.decoration` | tab | git status colour, session icon |
| `view` | params | a view a plugin declares in its manifest ([ADR-0017](../adr/0017-a-plugin-declares-its-views-in-its-manifest-and-the-app-picks-where-a-view-opens.md)): for a session, beside its chat, in the sheet or in a dialog; outside any session, as a `page` tab of the project that fills the main area, or over the whole `window` with only a top bar of the app's (its title and Close) |
| `onboarding.step` | — | a step of the first-run onboarding, after the agent's, under the contribution's `title` and `description`; the GitHub plugin's checks gh (`github/onboarding`) |
| `settings.section` | — | a plugin's page in the settings, in place of the rows generated from the manifest's `settings`; the plugin has an entry under Plugins even when it declares no setting, unless its manifest's `settingsSection` names a section of the app, where the contribution renders under that section's settings |

Plus non-visual contributions: `commands` (command palette), `keybindings`, `themes`, `fileIcons`, `editorExtensions`, `textReferences`, `transcriptActions`, `transcriptMarks`, `messageMarks`, `highlights`, `sessionActions`, `fileOpeners` (HTML preview, not built yet).

`ctx.textReferences.add({ pattern, component })` draws each match of `pattern` in the text of the user's messages and of the agent's answers with `component`, given the matched text, the session and a `fallback`; it never matches inside code, inline code or a link, except that a link whose text is its own address (a bare URL, which GFM turns into a link) is drawn by the first pattern that matches that whole address. The host adds `g` to the pattern's flags and refuses a pattern that matches empty text. At one position the pattern added first wins. The component draws `fallback` until it knows better: the text as it is, or the link a bare URL was. The host draws it too while the component's code loads, and in its place when it throws. The built-in `github` plugin draws `#45` as a `ReferenceChip` (an issue's or a pull request's state icon and tone, its kind and number, and a card after a hover) once `gh` confirms the number on the project's repository, and an issue or pull request URL of any GitHub repository the same way, labelled `owner/repo#45` when the repository is not the project's. The card's content is the host's `ReferenceSummary`, which the `prs` plugin's rows use too, inside a `ListRow` given it as its `body`.

`ctx.transcriptActions.add({ on, title, icon, run })` adds an action to a menu the app draws, so plugins that act on the transcript share one menu instead of each listening to the page and drawing its own. With `on: "selection"`, the action is a row of the menu that opens under text the user selected in the transcript ([DESIGN](../../DESIGN.md)), after the actions added before it, and `run` receives `{ sessionId, text, itemIds, parts }`: the selected text, the ids of the transcript items it covers, in transcript order, and the selection's part of each message drawn as its own row (a user message, or the answer of a turn that ended), with the message's `itemId`, `position` and `role` and the part's `start`, `end` and `text` in the message's drawn text (the text its row shows, the row of actions left out). With `on: "message"`, the action is a button of the row under a user message or a turn's final answer, after the app's own Copy and the actions added before it, and `run` receives `{ sessionId, item }`: the session's id and the message item. `role: "user"` or `"assistant"` limits it to that role's messages, both when absent. `usePressed({ sessionId, item })`, a hook the button calls on each render, draws `pressed` (its own title and icon) in place of the action's while it returns true, as "Pin" becomes "Unpin". The row shows at most four buttons; the rest go into a "…" menu. A throw or a rejection from `run` is written to the plugin's log and a notification says "<title> failed."; a selection's menu also closes as after any action. How the window reads the selection is in [transcript](transcript.md#in-the-window).

The plugin says what to mark and what to show in the transcript; the app owns how it is drawn, so two plugins cannot disagree on a colour and none takes the accent. Each of the three below is a hook the app calls on each render, and the component that calls it mounts again when a plugin adds or removes one:

- `ctx.transcriptMarks.add({ useMarked(sessionId) })` returns items (`{ id, position }`); the turn holding each, found by position among the session's user messages whatever pages are loaded, takes the marked colour in the column of marks.
- `ctx.messageMarks.add({ useMark(sessionId, itemId) })` returns `{ icon, label, run? }` or null for a user message or an answer: the app draws the icon in the message's left gutter, centred on its first line (left of the bubble for a user message), hidden while its row of actions shows, and a button running `run` when given; the card of the turn's mark shows the same icon left of the question's bubble. The first plugin to return one wins.
- `ctx.highlights.add({ useRanges(sessionId, itemId) })` returns ranges (`start`, `end`, `text` in the message's drawn text, and an optional `action` with a title, an icon and `run`). The app draws each line by line, one box of one height per line, in a layer over the row, so no text moves; a range whose offsets no longer hold its text is found again at the nearest place its text is, and is not drawn when the text is gone. A hover on a range deepens its boxes and shows its action over its first line.

`useJumpToItem()` takes `{ light }` as its third argument: `"message"` or a range of the message's drawn text, which the transcript brings to the middle of the view and lights twice once it is drawn.

`ctx.sessionActions.add({ title, icon, command, order?, usePressed?, useCount?, card? })` adds a 24px button to the column at the top of the transcript's right edge, above the marks ([DESIGN](../../DESIGN.md)). The app draws the button (size, hover, pressed state, focus ring, tooltip with the command's key, accessible name) and a click runs the command for the session on screen; `icon` is an app icon's name or a component given `{ sessionId }`, drawn in a 14px box and contained when it throws. `usePressed(sessionId)` is a hook the button calls on each render. `useCount(sessionId)`, a hook too, puts a count above 0 on the icon's corner, drawn by the app, and adds it to the button's name. `card`, a component given `{ sessionId, close }`, opens on the button's left on a click in place of running a command, with the menu's shape; `command` is then optional. Buttons go by ascending `order` (0 by default); every launcher of `ctx.views.addLauncher` is one at order 0, after every button of that order.

`ctx.completions.add(useCompletion)` adds a completion to the composer's message field: a hook the field calls on each render with `{ sessionId, draftText, repositoryFolders }`, which returns a `MessageFieldCompletion` (its trigger, title, items and messages) or undefined to open nothing. The field tries the completions in the order the plugins added them, and the first whose trigger starts the word at the caret opens the completion sheet. Because each is a hook, the field mounts again when a plugin adds or removes one, so the hooks keep their order. A completion's `filters` put groups of toggles in the sheet's head, each with a count of what matches the letters typed; the user can turn on several. A filter with `menu` is one button with that text, which opens a checklist of its options. An item's `replacement` takes the place of the trigger too, where `insert` follows it. An item's `pills` and `labels` make a second line under it; `prStatusPills` gives a pull request's pills by the session card's rules, so the `github` plugin's `#` and the `work-items` plugin's card show the same ones. The `composer` plugin adds `/` and `@` this way, and the `github` plugin adds `#`. `repositoryFolders` holds a folder of each git repository the session works in, before its first message too: one, or on a workspace the project folder the user picked, or every project folder when the session works across them all.

`ctx.fileIcons.add((row) => icon)` gives the `Tree`'s rows their icons ([ADR-0007](../adr/0007-the-file-tree-is-headless-tree-on-tanstack-virtual.md)): given a row's name, whether it is a folder and whether it is open, the function returns a React node, or null to leave the row to the next function, then to the `Tree`'s own icon. The functions are tried in the order the plugins added them, and the `Tree` draws the first icon given, an `<img>` at `--iv-tree-icon-size`. The built-in `file-icons` plugin gives them from a VS Code file icon theme, Gruvbox Material Icons, which it ships in its folder. With the `files.folderIcons` setting off, the `Tree` asks no function for a folder's icon and draws none.

`ctx.fileUrl(path)` is the URL of a file of the plugin's own folder, for an `<img>`: `ivin-plugin://<plugin id>/<path>`, which the desktop app serves from that folder, as it serves sent images ([ADR-0005](../adr/0005-sent-images-are-files-served-to-the-window-by-the-desktop-app.md)). It refuses a path that leads out of the plugin's folder, through `..` or a symlink. The built-in plugins' folders ship in the app's resources, their code left out.

`ctx.editorExtensions.add(extension)` adds a CodeMirror extension to the editor of every open file, after the core's: to take a key the core binds, a plugin wraps its keymap in `Prec.highest`. A plugin builds it from `@ivin/plugin-api/editor`, which re-exports the host's `@codemirror/state` and `@codemirror/view`: a second copy of CodeMirror would not recognise the host's extensions.

A failure with no place on screen is a notification: `notify({ kind?, message, action? })` (`kind` is `error` by default, or `warning`, `info`, `success`), and `ctx.notify` for a plugin. A command handler that fails with no place for its failure throws a `CommandFailure(message, retry?)`; `runCommand` shows it as a notification with Retry, and shows any other error as "<command title> failed." and lets it reach the log. The core's `session.archive` is the first: the failure it records for the session's row shows in a menu that is closed when the key is pressed. The stack is drawn in the session's chat, above the composer ([DESIGN.md](../../DESIGN.md#notification)).

A plugin's command opens its own sidebar tab with `ctx.sidebar.showPanel(name)`, which also shows a hidden sidebar and puts the focus in the tab's panel. A UI command and its default keybinding are declared with `ctx.commands.register("prs.refresh", { title, run })` and `ctx.keybindings.add({ key: "mod+r", command: "prs.refresh", when: "sessionList" })`. Without `run`, the command runs only through a handler a mounted component registers with `useCommandHandler`. The core lists its own commands and default keybindings in the `command` and `keybinding` modules, each core command with a group (Session, Composer, Tabs, Files, Editor, Changes, App), and a mounted component runs a core command that needs its state (the composer runs `composer.send`, All changes runs the commands of its `allChanges` area). A handler whose `enabled` is a function is asked at each run; when it answers false, the command goes to the handler before it, or the key keeps its default action, as ↑ does in the composer until the caret reaches the first line.

The command palette (`palette.open`, ⇧⌘P) lists the commands that have a handler when it opens, a plugin's under the plugin's name, and leaves out those registered with `hideInPalette: true` (the core's `tree.*` moves and `editor.nextSignature` / `editor.previousSignature`). It remembers the element that had the focus, gives the focus back to it, then runs the command, so a command bound to an area (`editor.*`, `allChanges.*`) runs on what had the focus; the editor's handlers stay registered for the last focused editor for that reason. A command can give `choices`, a function the palette calls when it opens, returning `{ placeholder, items, pick }` or null to leave the command out: running it in the palette lists the items, and picking one calls `pick` with its id. `composer.chooseModel`, `composer.chooseEffort`, `composer.choosePermissionMode` (⌥⌘P) and `view.moveTo` give theirs from the same lists their menus show. The commands last run from the palette are kept in the window's UI state, not across a restart. Go to session (`session.goTo`, ⌘K) is a separate quick pick of the selected project's sessions that are not archived. One keyboard handler on the window finds the keybinding for a key: an area is an element marked `data-keybinding-area="<name>"`, the areas around the focus are tried from the closest out, then the keybindings with no area. It ignores a key a control already used (`defaultPrevented`) or an input method is composing. The server watches `~/.ivin/keybindings.json` and streams it (`keybinding.watch`); the UI merges it over the defaults ([ADR-0003](../adr/0003-keyboard-shortcuts-are-keybindings-to-commands.md)). The settings page changes the file only through `keybinding.edit`, a list of edits applied in order or not at all: `add` appends an entry, `remove` and `replace` find one by its key, command and area as the file spells them (a `replace` of an entry already gone adds the new one), and `reset` removes every entry of a command and its `-command` entries. The server edits the file's text in place, so comments and the entries no edit names stay as they were, and refuses a file it cannot read (`KeybindingsFileInvalid`) rather than starting from its last valid content.

```tsx
import { defineUi, useAnnotations, useSession } from "@ivin/plugin-api/ui"

export const activate = defineUi((ctx) => {
  ctx.slots.add("session.badge", PrBadge, { order: 10 })
  ctx.slots.add("session.card", PrList)
})

function PrBadge({ sessionId }: { sessionId: string }) {
  const prs = useAnnotations(sessionId, "pr")
  return prs.length ? <PrIcon pr={prs[0]} extra={prs.length - 1} /> : null
}
```

A plugin gives a view its component in `activate` with `ctx.views.register(name, { component, title?, detail?, icon? })`, `detail` being a word drawn fainter after the title, such as `diff`, and dropped while `useLive` gives a title; a name the manifest does not declare is refused and logged in the plugin's log. The component gets `{ sessionId, params, placement, close }`; a `page` or `window` view's gets no `sessionId` (`OutsideSessionViewProps`), and its `useLive` only `{ params }`. `ctx.views.openOutsideSession("<plugin>/<view>", params, { placement? })` opens those views, each open method refusing the other's with a message that names the right one; the host component `WindowViewLayout` gives a `window` view a resizable left column (`sidebar`) beside a main area (`children`), its width stored per view. `ctx.views.open(sessionId, "<plugin>/<view>", params, { placement? })` and the hook `useOpenView` open any plugin's view: the placement is the user's setting, then the caller's, then the default, always one of the view's placements, and opening a view equal to an open one (same name, equal params) selects it. A view no active plugin registers shows the plugin failure message where it would be, and one that throws shows the slot failure, written to the plugin's log. The app's own file and diff views are the `files/file` (`{ path, line? }`) and `changes/diff` (`{ path, kind }`, `kind` being `working` or `committed`) views: their editor stays in the app, as the host components `FileView` and `DiffView` those plugins render, and a user plugin with the id `files` or `changes` replaces them. A background task's detail is the `tool-calls/task` view, which a subagent's run draws through the host component `TaskRun`; the agent's edit of a file outside the session's working folder is the `tool-calls/outside-diff` view ([transcript](transcript.md)). An open view moves to another of its placements from its frame's "Move to" menu ([tab](tab.md)).

Hooks available to plugin components: `useSession`, `useSessions` (every open project's, each with its harness, its status and when that status began), `useProjects` (the open projects and the selected one), `useSelectedSessionId` (the session on screen), `useTabs` (the selected project's tabs, `{ projectPath, sessionId }` for a session's and `{ projectPath, view, params }` for a page's), `useSessionListStatus` (whether the selected project's tabs have loaded, whether its tabs or sessions failed to, and a retry), `useOpenTab` (selects the session's project too), `useMoveTab` (moves a tab before or after another of the selected project's), `useDragReorder` (reorders a list by dragging its items along one axis, as the tab bar does; each item spreads `item(key)` on a `Stack`'s `reorder` prop), `usePendingApproval` and `usePendingQuestion` (the approval or the questions the session waits on, re-rendering only when that item changes), `useUsage` (the session's tokens and cost, summed by the server over the whole session), `useSessionActions` (Copy session ID, Copy <harness> session ID once the agent has given its own, Archive and Delete for a session's menu, and the last of them that failed), `useAllSessionsActions` (Archive all and Delete all for a list of sessions, asking once, each session's failure showing through `useSessionActions`), `useAgentCommands` (the session's agent commands through `session.listAgentCommands`, loading, listed, failed or none for a harness without them, and a `refresh` that keeps the list shown), `useBrowsableFolders` (the checkout and worktrees a session's file calls may take as their `folder`, through `file.listBrowsableFolders`; every file hook below takes that optional `folder` last, in place of the working folder), `useListFolder` (one level of a folder of a session's working folder, through `file.listFolder`, or the message for why it failed), `useOpenView` (opens a plugin's view for a session, or the failure), `useOpenFile` (opens a file of the session's working folder as the `files/file` view, at a line and a match when given, or the failure), `useJumpToItem` (scrolls a session's transcript to the row that holds an item, by its id, loading the pages it needs, or the failure; [transcript](transcript.md)), `useListFiles` (every file of the working folder that git does not ignore, through `file.listFiles`, or the failure), `useTextSearch` (the lines of the working folder's files that match a query, through `file.searchText`, searched again after each change on disk, with a retry), `useListOutsideFolder` and `useOutsideFolder` (one level of a folder named relative to the project folder, such as `../`, through `file.listOutsideFolder`, or the failure), `useFolderChanges` (runs a callback with each batch of paths `file.watch` streams while mounted), `useGitStatus` (the working folder's changed files, through `file.gitStatus`, read again after each change on disk, with the message for why it failed and a retry; `file.listFiles` and `file.gitStatus` fail with `GitFailed` when git cannot read the repository), `useFileOnScreen` (the file the session's tab has selected beside its chat, when it is of the given folder), `useFolderToReveal` (the folder the user last clicked as inline code in an answer, to show in the file tree), `useSettings` (the user's settings over the defaults, kept up to date with `settings.json`, with each plugin's own values by plugin id under `plugins`), `useChanges(sessionId, kind)` (the working folder's changes, listed again after each change on disk, with a retry after a failure: `"working"` for the uncommitted ones, through `file.listChanges`, `"committed"` for what the commits of the session's branch changed since it left `origin/<default branch>`, through `file.listCommittedChanges`), `useOpenDiff` (opens a file's diff of either kind beside the session's chat as a sub-view, or the failure), `useDiffOnScreen` (the path and kind of the diff the session's tab has selected), `useDiscardChanges` (discards uncommitted changes through `file.discardChanges`, or the failure with git's output), `useTask` (a background task of the session, running or ended) and `useTaskOutput` (a command task's output, read again every second while it runs), `useAnnotations`, `useAnswerApproval` and `useAnswerQuestion` (answer an open approval or question of a session, or return the failure), plus the design system components (`Button`, `IconButton`, `Icon`, `Menu`, `Dialog`, `Tooltip`, `Text`, `Stack`, `Block`, `Disclosure` (with `actions` at the end of its heading; its summary can depend on whether it is open), `CodeBlock`, `StatusMark`, `MeterCard` (labelled 6px bars for percentages side by side in one framed card, each with its value and a detail text, and a band under them for folded detail), `Markdown` (given a `sessionId`, its file links and the paths written in its inline code open beside that session's chat), `FilePath` (a path that opens its file beside a session's chat the same way, for a plugin that shows a path outside an answer), `ActionSheet` (with an `aside` in its title row and a footer of key hints and actions), `KeyHints` (a row of keys, each with its action), `OptionList`, `ChoiceList` (radio buttons or check boxes with descriptions, numbered, and an optional last option answered in the user's own words), `Steps`, `ListRow` (its `meta` ends the title line and its `subtitleMeta` the subtitle line; its `contextMenu` opens on a right click), `ListSection` (its label can be left to screen readers), `SessionMark` (it takes the session's harness, its status and, while it waits, what it waits on), `RelativeTime`, `ProjectMark`, `Tree` (on headless-tree and TanStack Virtual, [ADR-0007](../adr/0007-the-file-tree-is-headless-tree-on-tanstack-virtual.md): VS Code's explorer selection and keys, each key a command in the `tree` area; the plugin gives it the rows, opens folders when asked and opens files on `onOpen`; a row may carry its git status and the part of its name that matched, and `revealId` selects a row and scrolls to it), `ChangeList` (groups of changed files under a heading that folds them, each row with its file icon, status letter and line counts, a Discard button on hover and a Discard all button on the heading, one tab stop moved through with the arrow keys, a keybinding area for the plugin's commands and the focused row reported to it; a group names its Discard commands, whose keys the row, the heading and the buttons' tooltips show), `SearchField` (36px with Match case, Match whole word and regular expression toggles, and a message under it, when asked), `Switch` (with its label), `TextSearchResults` (a search's matching lines in a framed block per file that folds, with syntax colours and the matches marked, one tab stop moved through with the arrow keys), `Chips` (a row of single-choice filters, each with its count), `QuickPick` (a field over a list of choices in a popup at the top of the window), `MessageField` (a message's text and images; `working` circles its border with two lights while the agent works; its `completion` docks a sheet that completes the word after a trigger, which the field's keys drive, for the `/` menu now and `@` mentions later; its `suggestion` shows in place of the placeholder while the draft is empty, and Tab or → puts it in the draft), `TaskRun` (a subagent task's whole run, drawn as a turn and followed live)) and the helper `formatToolInput`, so plugins look native; the host supplies them, so a plugin never imports a UI library ([ADR-0002](../adr/0002-design-system-on-base-ui-and-css-custom-properties.md)). The package declares the types of all of these itself, in `types.ts`, and imports nothing from `@ivin/contracts`; the host passes the contracts' objects and a type test in the UI package keeps the two in step ([ADR-0014](../adr/0014-the-plugin-api-declares-its-own-types-and-one-hook-per-piece-of-data.md)).

A plugin draws a web page with `WebPage` (`url`, which a later change loads, and which may be empty: the page is then created by the first address typed in its `bar`; `pageKey`, which keeps the page while a `WebPage` or `useKeepWebPage(pageKey)` with that key is mounted; `onStateChange`, with the page's address, title, history and whether it failed; and a `ref` for `navigate`, `back`, `forward`, `reload`, `stop` and `focus`; `bar`, which draws the host's bar over the page, with back, forward, reload, the editable address and "Open in default browser", since a plugin ships no CSS). It fills its parent, says why in its place with a Retry when the page fails to load, and needs no permission in the manifest ([ADR-0027](../adr/0027-a-web-page-is-a-view-of-the-desktop-app-laid-over-the-window-in-one-storage-for-every-page.md)). To open an address in the browser view, a plugin calls `ctx.views.open(sessionId, "browser/page", { url })`.

### Plugins building on plugins

Plugins share through three soft channels; none makes a plugin fail when another is absent:

- **Annotations.** A kind shared by several plugins has its `data` shape defined in `contracts`, `pr` first. Whoever writes it and whoever renders it need not know each other.
- **Commands with a result.** `ctx.commands.run("github.refresh", args)` calls another plugin's command and returns its result, or fails with an "unknown command" error. These calls are untyped across plugins.
- **Core services**, for what no forge or tool owns: git, `ctx.poll`, `ctx.exec`. The account a project uses on a forge belongs to that forge's plugin: `github` keeps it in the plugin's storage, keyed by the project's path.

The core knows no forge. GitHub is a built-in plugin (`github`: PR detection and polling with `gh`, `#` issue mentions) that writes `pr` and `issue` annotations, and the `work-items` plugin renders them. A GitLab plugin writing the same annotations gets the same UI.

Plugins declare no dependency on each other: that would bring load order, cascading reloads and an API version per plugin. It can come later as an optional manifest field, without breaking existing plugins, when a real feature needs typed calls into another plugin.

### API stability

The plugin API version a plugin is built for is the range of `peerDependencies["@ivin/plugin-api"]` in its `package.json`. It stays at `^0` until the fork is replaced (milestone 4): the API breaks freely while fork features are ported, and built-in plugins are fixed in the same commit. `@ivin/plugin-api` 1.0.0 is published at the switch; from then on the host refuses a plugin built for a newer major and warns on an older one. Built-in plugins declare the current major, so any breaking change shows up in our own code first.

## Agent-facing surface

### Files

```
~/.ivin/
  settings.json        JSONC, watched
  keybindings.json     watched and edited, key → command, see ADR-0003
  logs/ivin.log        raw errors from the server and the UI, see ADR-0004
  themes/<id>.json     colours + CSS overriding the `--iv-` variables; filename is the id
  plugins/<id>/
  cache/plugins/       compiled bundles, by content hash
  run/ivin.sock
<repo>/.ivin/
  settings.json        project settings (on-save commands…)
  plugins/<id>/
```

Writes go through a temp file and a rename, so the app never reads a half-written file. An invalid file keeps the last valid version and reports the parse error (`ivin doctor`).

The server reads `settings.json` and streams it (`setting.watch`). `setting.get` reads a setting at a dotted path, and `setting.set` checks the path and the value against the `Settings` schema (its type, or for a setting with fixed values one of them, which a refusal lists), then edits that one value in place (through `jsonc-parser`), keeping the file's comments and layout; it refuses a file it cannot parse rather than rewrite it. Its settings so far, with their defaults:

```jsonc
{
  "tabs": { "stopAgentOnClose": true, "newTabPosition": "end" }, // or "afterCurrent"
  "worktrees": { "removeOnTabClose": true, "newSessionFolder": "checkout" }, // or "newWorktree"
  "files": { "folderIcons": true },
  "window": { "layout": "panels" }, // or "plane"
  "sidebar": { "layout": "strip" }, // or "rail"
  "transcript": { "stepLine": "onHover", "messageActions": "inline" }, // or "always"; or "floating"
  // 0 keeps idle agents running; promptSuggestions false: no prompt suggestion (session.md).
  "agents": { "stopWhenIdleMinutes": 10, "promptSuggestions": true },
  // automaticCheck false: no check until Check for updates is run.
  // beta: the newest release, beta or not; on by default when the installed version is a beta.
  "updates": { "automaticCheck": true, "beta": false },
}
```

The settings page shows the streamed settings and writes a change through `setting.set`, as `ivin settings set` does. After the app's own sections it shows one section per plugin that declares settings in its manifest, built from the declarations (a switch, a number field, a text field or a list, by type). Each setting's label and description sit beside the `Settings` schema, in `settingSections` in `contracts`, and a test fails when a setting has none. The page opens `settings.json` in the system's app for JSON files through the desktop app (`window.ivin.openSettingsFile`), which first creates the file when it is missing; its Keybindings section opens `keybindings.json` the same way (`window.ivin.openKeybindingsFile`), and changes it through `keybinding.edit`.

### CLI

```
ivin session annotate --kind pr --data '{"url":"…","relation":"referenced"}'
ivin session rename <title>                             # the agent names its session's work
ivin link <url> --as <relation>                         # sugar over annotate, for a pr or an issue
ivin theme set <id> | ivin theme list
ivin settings get|set <path> [value]
ivin plugin list | reload <id> | logs <id> | lock <id> | new <id>
ivin plugin check <id>                                  # type-check against the plugin API
ivin plugin enable|disable <id>
ivin run <command> [--args json]                        # any plugin command, its result as JSON
ivin logs                                               # raw errors of the server and the UI, ADR-0004
ivin doctor
```

Commands default to `$IVIN_SESSION_ID`, so an agent annotates its own session without knowing its id.

Shipped so far:

- `ivin doctor`, one line per check (the app's version, the socket, `settings.json`, `keybindings.json`, the program the harness runs, found on the server's `PATH`, and the install of each skill ivin ships), exit 1 when one fails.
- `ivin session annotate --kind <kind> --data <json> [--ns <ns>] [--session <id>]`: `ns` defaults to `cli`, the session to `$IVIN_SESSION_ID`; with neither, or with invalid JSON or data that does not fit a defined kind, it exits 2. `--json` prints the stored annotation.
- `ivin link <url> --as <relation> [--session <id>]`: writes a `pr` or an `issue` annotation in the `cli` namespace, with the same session default; the URL decides which. It must be a GitHub pull request or issue (`…/<owner>/<repo>/pull/<n>`, `…/issues/<n>`) or a GitLab merge request or issue (`…/<group>/<project>/-/merge_requests/<n>`, `…/-/issues/<n>`) on any host; what follows the number is dropped and the path lowercased, so `…/pull/1/files` links the same pull request as `…/pull/1`. Another URL, or a relation the kind does not take, exits 2.
- `ivin session rename <title> [--session <id>]`: sets the session's title, with the same session default, as the agent's rename. A blank title, or no session, exits 2; an unknown session, or one the user renamed, exits 1 and leaves the title as it is. `--json` prints `{ ok, title }`.
- `ivin plugin lock <id>`: writes the plugin's `pnpm-lock.yaml` from the `dependencies` of its `package.json`, keeping the versions its current lockfile holds. An unknown id, or a failed resolution, exits 1.
- `ivin plugin reload <id>`: compiles both halves again and swaps the running ones, then prints the state each half reached; it does by hand what the watcher does at each edit. An unknown id exits 1.
- `ivin plugin check <id>`: prints one `file(line,column): error TSxxxx: message` line per type error of the plugin's sources and exits 1 when there is one; a plugin with no `tsconfig.json`, or an unknown id, exits 1 too.
- `ivin plugin new <id>`: creates `~/.ivin/plugins/<id>/` with a UI half and a server half that each do one visible thing. An id that is not lowercase letters, digits and dashes, or that a plugin has, exits 1.
- `ivin plugin logs <id>`: the plugin's failures, oldest first, one per line with its time, from `~/.ivin/logs/plugins/<id>.log`; `--json` prints `{ id, lines }`. A missing id exits 2.
- `ivin run <command> [--args <json>]`: runs a command a plugin's server half registered with `ctx.commands.register`, and prints its result as JSON (`--json` prints `{ command, result }`). A command nobody registered, or one that throws, exits 1; `--args` that is not JSON exits 2.
- `ivin settings get [path]`: the settings in use, one `path = value` line each, or the value at a dotted path; `--json` prints `{ path, value }`.
- `ivin settings set <path> <value>`: the value is read as JSON, else as a string. An unknown path (it lists the known ones), a value of the wrong type, or a `settings.json` that does not parse exits 1 and leaves the file as it is. A missing file is created holding only that value.

- **Running it.** `apps/cli` is bundled by tsdown into one file, shipped as `Resources/cli/ivin.js`. At each launch main writes `<userData>/bin/ivin`, a shell script that runs that file with the app's own Electron as Node (`ELECTRON_RUN_AS_NODE=1`), so `ivin` needs no Node and follows the app when it moves.
- **In the user's shell.** The settings page's Command line section (or the `cli.installInShell` command) asks the server to link `ivin` into the user's shell: main passes the script's path as `--cli-command`, and `cli.installInShell` puts a symlink to it in `/usr/local/bin` when ivin can write there, else in `~/.local/bin`, creating that folder, without asking for admin rights. Installing again replaces ivin's own link (a link to that script), and an `ivin` there that is anything else is left alone and reported (`ShellCommandNotOurs`). With neither folder writable it fails naming each one and why (`ShellFoldersRefused`). `cli.getShellInstall` finds the link, and says whether its folder is on the `PATH` of the user's login shell (`$SHELL -ilc`, 5 s at most), since an app opened from the Dock does not get that `PATH`.
- **Every command** takes `--help` and `--json` (stdout gets `{ "ok": …, … }`, or `{ "ok": false, "error": { "reason", "message" } }`), and exits 0 (ok), 1 (failed), 2 (invalid usage) or 3 (ivin is not running). It reaches `$IVIN_SOCKET`, else `~/.ivin/run/ivin.sock`. The CLI writes its own messages; the raw error stays in the server's log ([ADR-0004](../adr/0004-the-ui-writes-error-messages-and-the-server-logs-raw-errors.md)).
- **Time limit.** A command exits 1 with "ivin did not answer within N s" when the app has not answered after 30 s (5 minutes for `plugin lock`, 2 minutes for `plugin check`, a minute for `plugin reload`), also when it accepted the connection and never answers.
- **The socket.** The server removes it on a clean exit. At start it replaces one nobody answers on, left by a crash, and leaves alone one another running ivin answers on: that launch then serves no socket, logs why, and gives its agents an empty `IVIN_SOCKET`, so their `ivin` says so instead of reaching the other app.
- **What the socket serves.** Only the RPCs the `ivin` commands call, listed in `CliSocketRpcs` (`packages/contracts/src/rpcs.ts`), since every agent can reach the socket: a new command adds its RPC there. The server drops a line that is not JSON and closes a connection that sends more than 1 MiB without a newline.
- **Tests** run the built `ivin` as a child process against an in-process server on a temporary socket with an in-memory SQLite (`apps/server/src/rpc/cli-server.ts`).

### Skills and docs for agents

The app ships two skills, installed into supported harnesses at launch: `ivin-customize` (files, CLI, themes) and `ivin-plugin` (plugin format, API reference, slot list, the edit → `plugin check` → reload → `plugin logs` loop). `@ivin/plugin-api` types are the API reference; each built-in plugin is a worked example.

Both are kept in `apps/server/skills/`, one folder each, and shipped as `Resources/skills/`: the server installs every folder it finds there.

- **Where.** The harness names the folder it reads the user's skills from (`skillsFolder` on the `HarnessProvider` port): Claude's is `$CLAUDE_CONFIG_DIR/skills`, else `~/.claude/skills`. A harness with none gets no skill.
- **When.** At each launch, before serving, the server copies each skill there when its folder is absent, or when ivin wrote it (a `.installed-by-ivin` marker file holding a hash of the skill's files) and the bundled skill's hash differs. A folder of that name without the marker is the user's and is left as it is. The copy goes to a hidden folder beside it, then is renamed into place, so a crash never leaves a half-written skill; the next launch removes what a crash left.
- **Report.** The result of each skill (installed, updated, up to date, not ivin's, or failed, with the folder) is logged, a failure's raw error in `ivin.log`, and shown by `ivin doctor`; only a failure fails its check.

### MCP, later

Once the CLI is stable, an optional `ivin` MCP server can expose the same commands (no shell per call, structured results), injected through `harness.beforeSpawn` with an allowlist. It wraps the RPC layer; it never becomes the only way in.

## Example: session PRs

The feature that started this design, as two built-in plugins: `github` knows the forge, `work-items` shows issues and pull requests whatever the forge.

- `github`'s `server.ts` looks up the pull request of a session's branch with `gh pr list --head` when the session starts and when its branch changes (`sessions.onCreated`, `sessions.onChanged`), keeping those whose head repository belongs to the repository's owner, and none on the default branch; it writes it with `relation: "branch"`.
- It watches `transcript.onEvent` for a `gh pr create` or GitHub MCP `create_pull_request` result holding a PR URL, and adds a `pr` annotation with `relation: "created"`. Deterministic, free, no agent cooperation needed.
- It draws `#<number>` in the transcript as a chip for the issue or pull request of that number on the project's repository, and an issue or pull request URL as a chip for it (`textReferences`), read with `gh api` through its `github.reference` command (the plugin's README says how it caches them).
- It turns the `citation` the server stores from a session's first message into an `issue` or `pr` annotation with `relation: "referenced"` and `role: "subject"`, on the project's GitHub remote, asking `gh` whether the number is an issue or a pull request.
- The agent adds what detection can't see with `ivin link <url> --as referenced` (`--role subject` when the session works on it); the `ivin-customize` skill tells it when. A sweep every minute reads every namespace's `pr` annotations (`annotations.listAll`) to find them.
- It polls each open PR's state, checks, review and mergeability with `ctx.poll` and `ctx.exec("gh", …)` (every 3 minutes; every 30 s while checks run and for 5 minutes after the agent runs `git push`, the first fetch 10 s after the push; at once when the window shows again; at once when the window takes the focus, or when a session's card opens for that session's pull requests, unless fetched less than 5 s before; never again once merged or closed) and writes them to its own `pr` annotation for that URL; a failure is kept in `error` until the next success. It reads each issue's title and state the same way into its own `issue` annotation, every 10 minutes, at once on the window focus or a card opening, and never again once the issue is closed.
- Each status poll also reads the issues the pull request closes (`closingIssuesReferences`, so a link made by hand in GitHub's sidebar counts) and the issues its description names (`#N` and links of its repository, outside comments and code, at most ten numbers, each asked of `gh api` because a `#N` can be a pull request; the ones it closes are left out), and writes them on the `pr` annotation as `closes` and `mentions`, URLs in `forgeUrlOf`'s form. A failed lookup keeps the mentions found before. No `issue` annotation is written from them.
- Each project can use one of the user's `gh` accounts, chosen in its Settings section and kept in the plugin's storage under the project's path, which also works for a project opened from a `.code-workspace`. Its token goes to every `gh` call for the project and to the agent through `harness.beforeSpawn` (`GH_TOKEN`). An account chosen earlier in the repository's local git config (`ivin.githubUser`) is still read.
- `work-items`'s `ui.tsx` reads the `pr` and `issue` annotations of every namespace, one item per URL, and fills `session.badge` (a status tile on the row and the tab for the lead subject, `+n`) and `session.card` (the subjects, then a "Related" section, with a remove action that deletes every annotation of that URL). Under each pull request's pills it draws a folded disclosure naming the issues of its `closes` (always) and of its `mentions` that the session also links, which opens to one link per issue; the title and state come from the issue's annotation, or from `github.reference` for an issue the session does not link. An issue named there is left out of the lists and of the badge's `+n`, and shows under each pull request that names it.

In the fork this took hooks in 10 upstream files; here it touches no core file.

## Porting the MonoCode fork

The fork's `docs/fork/` entries are the backlog. Each feature becomes a built-in plugin unless it is core behaviour.

This table lists what the fork added, not what it sits on. The base app MonoCode provides (editor, file explorer, diff, git, worktrees, tabs, terminal, three harnesses) has to be rebuilt too, and is the larger part of the work; the milestones are ordered around it.

| Area | Fork features | Extension points |
|---|---|---|
| Core (not plugins) | worktree adoption, default-branch start, steer delivery, background tasks, stop on tab close, worktree cleanup, git spawn perf, dev builds | harness layer, session lifecycle |
| Transcript | expandable commands, background command logs, subagent detail view, sent skill highlight, inline code links, inline images, image gallery, user bubble | `transcript.*`, `composer.above`, themes |
| Composer | approval sheet, double Escape clear, `/clear`, Claude native commands, `#` issue mentions, `@` file mentions (built; `@../` lists the folders above the project folder, so the agent may read files outside the working folder, [ADR-0025](../adr/0025-the-at-menu-lists-the-folders-above-the-project-folder-by-names-only-when-the-user-types-at-dot-dot-slash.md)), status line | `composer.*`, `commands`, `keybindings` |
| Sessions & GitHub | branch PR link, multiple PRs, title-tab session card, GitHub account per project | `session.badge`, `session.card`, `tab.decoration`, annotations, `harness.beforeSpawn` (env `GH_TOKEN`) |
| Sidebar & layout | inactive sessions, Working panel, Monos collapse, stacked side panels, swap side panels, session sub-tabs, dock follows session | `sidebar.*`, `view`, layout API |
| Files & editor | explorer reveal and toolbar, code fonts, VS Code keys, tsgo navigation, HTML preview, tab git status, worktree icons, branch picker fetch and worktrees, code workspaces, project on-save commands | `editorExtensions`, `fileOpeners`, `fileIcons`, `tab.decoration`, project settings |
| Look | Gruvbox theme, tab dividers | `themes`, `fileIcons` |

The composer's `@` menu lists the working folder's files and folders from `file.listFiles`, kept up to date by `file.watch` (`useFileList`); folders are derived from the file paths, and the letters typed are ranked by `rankFiles`, the ranking behind Go to file. `@folder/` lists that folder's content. The message goes to the agent as typed, and Claude Code reads `@path` in a `stream-json` user message as it does in its terminal interface.

### Window shell

The window follows `window.layout`. With Two panels, the sidebar and the main area are two cards 6px apart on the window ground; with One plane, the default, the sidebar runs the window's full height beside the main area, and its top row and the tab bar share one 40px row. When the layout changes, the window calls `window.ivin.setWindowLayout`, and the desktop app moves the macOS traffic lights onto that row. The sidebar opens on a header row (macOS traffic lights, a sidebar toggle on ⌘\, the Settings button, back and forward over the sessions opened in this window, kept in memory), then the list column, and follows `sidebar.layout` for the open projects: with the strip, the default, the project select heads the list column and a row of project buttons, then an open-folder button (native folder dialog), closes the card; with the rail, a column of project buttons (its creature, with the count of sessions waiting on the user) and the open-folder button sits beside the list column. The list column has a head with the selected project, New session, and a menu with Archived sessions and Close project; Archived sessions (or `session.showArchived`, ⇧⌘A) replaces the column with the project's archived sessions, each restored or deleted from its row, until its back button or Escape. Under the head, a row of tabs: Sessions (`sidebar.showSessions`, ⌃1), then one tab per `sidebar.panel` contribution in the order of its `order`, Files (`files.show`, ⌃2) then Changes (`changes.show`, ⌃3); the selected tab is kept between launches. `sidebar.focus` (⇧⌘1) shows a hidden sidebar and puts the focus in its selected tab without changing it. Sessions lists the project's sessions that have an open tab, in tab order, then the `sidebar.section` contributions, such as the folded "Inactive sessions". Files shows a tree of the working folder of the session on screen and follows it when another session comes on screen: folders open one level at a time, each listed by `file.listFolder`, which flags what git ignores (shown only while the user asks), leaves out the `.git` folder, and refuses a path that leads out of the working folder, through `..` or a symlink. The tree lists a folder again when `file.watch` reports a change in it, colours rows by `file.gitStatus`, opens the folders of the file on screen and selects it, and a filter field narrows it to the files of `file.listFiles` whose name holds the text. Go to file (`files.goToFile`, ⌘P) ranks the same list by the letters typed and opens the chosen file. Across the bottom of the card, under the list column, the `sidebar.bottom` contributions: the "Working" panel, listing the sessions of every open project that wait for an approval or an answer ("Needs you", each with its command and Allow and Deny, or its first question) or run ("Running"), except the one on screen. The card's width and the bottom panel's height are resized by drag and kept between launches. The main area sits on the plain app background; its 40px top bar is the selected project's tab bar, where each tab shows its session's title and state, has a close button for the mouse, and reorders by drag or with `tab.moveLeft` and `tab.moveRight`; `tab.new` (⌘T) and the bar's + button start a session in the project and open its tab, at the end of the bar or right after the selected tab, as `tabs.newTabPosition` says; `tab.close` closes the selected one; `tab.next` and `tab.previous` (⌃Tab and ⌥⌘→, ⌃⇧Tab and ⌥⌘←) select the next or previous tab, going round the bar, `tab.goTo1`…`tab.goTo8` (⌘1…⌘8) the tab at that place and `tab.goToLast` (⌘9) the last one; a right click on a tab opens the session's menu without Rename. A session row's menu, also opened by a right click on the row, holds Rename, Copy session ID, Copy <harness> session ID, Archive and Delete, and `session.archive` (⇧⌘⌫) archives the session on screen. Archiving a working or waiting session, and any delete, ask first in a dialog; a failed archive, restore or delete shows its message under the session's row. Under it the selected tab shows its session (transcript and composer); `composer.focus` (⇧⌘2, ⌘L) puts the focus at the end of its message field, showing the chat first in full width, and `tab.focusCard` (⇧⌘3) in the files card's selected file, and the files card's `tab.nextCardTab` and `tab.previousCardTab` are on ⌃⌘→ and ⌃⌘←; a project with no tab shows an empty message. With the card hidden, the toggle and arrows move to the top left of the main bar.

A project is a pixel creature (8x8, mirrored, generated from its name, one of six `--iv-project-hue-*` hues) unless the user chose another creature, hue or an image of their own ([project](project.md)). A session row is the mark of the session's harness with a status overlay; a project button shows how many of its sessions wait on the user, and a session waiting on the user is outlined. Each harness mark keeps its brand colour, the one colour outside the tokens; a harness with no mark of its own shows a neutral agent mark.

The status line under the composer and each sidebar session row show the session's branch, with a checkout or worktree icon. A session with no message yet shows its composer in the middle of the window, under "What should we work on in <project>?"; the status line then opens a menu to pick Current checkout, New worktree or one of the project's worktrees. A session whose worktree was deleted shows its struck branch and "deleted" there, and its composer is replaced by the question "Where should the agent continue?" with the same choices, New worktree chosen first.

**Onboarding.** On a first launch the window shows the onboarding instead of the screen with no project. `onboarding.get` says whether it is due: until it was finished or skipped (a row in the `onboarding` table, kept by the `onboarding` module), and only while no project was ever opened, so a user who had ivin before never sees it. Finishing or skipping calls `onboarding.finish`, and the window closes it at once whatever the call does; the Show onboarding command shows it again without asking the server. Its agent step calls `server.checkHarness`, which looks the harness's program up on the `PATH` again at each call (after the login shell's `PATH` is read) and gives its install command, which the provider's module owns. Its settings step writes through `setting.set`, as the settings page does. Plugins add steps through the `onboarding.step` slot; a `SetupCheck` in a step reports its state to the onboarding through a React context, so a plugin's missing program also offers to go on without it. The packaged-app tests start on an empty database, so their launch helper sets `IVIN_SKIP_ONBOARDING=1`, which makes the server finish the onboarding at startup.

Designs decided but not built yet are listed under "Pending designs" in [`DESIGN.md`](../../DESIGN.md).

Layout features (stacked or swapped panels, sub-tabs) are where the slot model is weakest; expect to grow a small layout API (`ctx.layout.registerPanel`, panel placement settings) while porting them.

## Build and release

- **One version.** The whole monorepo carries a single semver version, `0.x` until the switch. The plugin API's version, `@ivin/plugin-api`'s, is separate and does not follow it.
- **Packaging.** electron-builder, macOS arm64 only at first; CI also builds a Linux x64 folder that only the end-to-end tests use. `node-pty` is the one native module: it is rebuilt for Electron and unpacked from the asar archive.
- **Releases** ([ADR-0013](../adr/0013-releases-are-unsigned-and-published-by-a-workflow-started-by-hand.md)). A workflow started by hand (`release.yml`), on the stable or the beta channel, runs release-it, which bumps the version from the conventional commits, writes `CHANGELOG.md` and tags `vX.Y.Z` (`vX.Y.Z-beta.N` for a beta), then builds the macOS arm64 app, signed ad hoc, and publishes it as a zip and a DMG in a GitHub Release, a pre-release for a beta. The app reports the monorepo's version.
- **Updates** (how it works: Updating the app, under Processes). The app reads the manifest and the zip of the latest release itself. `electron-updater` is out: macOS auto-update needs a signed app, so an Apple Developer ID, which would reopen the choice.
- **Packaged early.** CI builds the packaged app and launches it from milestone 1 on, because `utilityProcess` paths, the asar archive and the native module only fail there.

## Milestones

1. **Skeleton**: Electron + server process + RPC, one project, Claude harness, transcript view, composer, SQLite. Slot renderer and `activate(ctx)` in place, with built-in plugins imported statically. A packaged build that launches, checked in CI.
2. **Daily driver, narrow path**: Claude only. Worktrees, tabs, sidebar, files, diff, terminal. The fork features used every day, each as a static built-in plugin, session PRs first. `ivin` CLI with `session annotate`, `settings`, `theme`. The plugin API takes its shape here, at `@ivin/plugin-api` 0.x. Signed releases and auto-update.
3. **Plugin host**: plugin host process, manifest, Rolldown loading, hot reload, error isolation, safe mode, content-hash trust, logs, `ivin plugin …`. Built-in plugins move to the dynamic path.
4. **Switch**: Codex and ACP harnesses; port the rest from `docs/fork/` as needed; stop adding features to the fork; freeze the plugin API as `@ivin/plugin-api` 1.0.0.
5. **Later**: MCP wrapper, headless server for remote and mobile, plugin sharing.

## Open questions

- Evolving stored data. Owning the transcript means a change to an event's shape meets events already stored. The SQLite schema moves by numbered, forward-only migrations, run at server start in one transaction and recorded in the database; a server that finds a newer schema than it knows refuses to start. Still to settle: a version on transcript events and annotations, and whether old ones are rewritten or upcast on read.

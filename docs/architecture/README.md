# ivin — architecture

ivin is a desktop app to run and supervise coding agents (Claude Code, OpenCode, Antigravity, ACP agents), built so that **the user's agents can change it**: through files and a CLI for anything declarative, and through TypeScript plugins for anything else.

The terms are in [`GLOSSARY.md`](../../GLOSSARY.md), the decisions in [`docs/adr/`](../adr/), how code is written in [`docs/conventions/`](../conventions/README.md), the UI in [`DESIGN.md`](../../DESIGN.md).

## Principles

1. **Everything is a plugin, including our own features.** Built-in features use the public plugin API. If one can't, the API is missing something; fix the API, not the feature. The window frame is the exception: the app keeps the sidebar's and the tab bar's envelopes and the tab model, and built-in plugins draw what is inside them ([ADR-0009](../adr/0009-the-window-frame-stays-in-the-app-and-its-features-are-plugins.md)).
2. **Files and a CLI before tools.** Settings, themes and keybindings live in watched files, reachable through the `ivin` CLI. Agents already master files and shells, on every harness. An MCP server may later wrap the same RPCs, never replace them.
3. **A broken plugin must not take the app down, and the app always recovers.** Agents write most plugins. Server halves run in their own process, UI errors are contained to the plugin's slot where React allows it, and safe mode covers the rest.
4. **Don't reinvent the harness layer.** Provider protocols come from T3 Code and MonoCode (MIT; copied code is credited in `NOTICE`). Neither is a dependency.
5. **Light and leak-free by default** (see [Performance and memory](#performance-and-memory)).
6. **Effect inside, plain TypeScript at the edge.** The core is Effect v4; the plugin API is functions, promises and React hooks. Agents write v3 idioms by habit. `effect/unstable/*` can break in minor releases: Effect is pinned to an exact version.
7. **No harness is special.** Claude Code is one implementation of the `HarnessProvider` port. Only a provider's module in `packages/harness` knows a harness's protocol, flags, names or tools; everything else says "the agent" and reads the session's harness when it must show a name, mark or run option.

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

- **server** is the source of truth and persists to SQLite; the renderer holds a read model fed by RPC streams, in atoms (`@ivin/state`) so one model serves the UI and plugins. It runs in a `utilityProcess`, so a slow git call never freezes the window and it can later run headless. Agent processes are its children. Built-in plugins' server halves run in a worker thread of its own, the `builtin` group ([ADR-0043](../adr/0043-built-in-plugins-server-halves-run-in-a-worker-of-the-server.md)); no user, external or project plugin code runs inside it.
- **plugin host** is a child of the server running the other plugins' server halves in worker threads, its main thread running no plugin code. One worker per group: `shared` (user, external and project plugins) and `quarantine:<plugin id>`. It starts with the first such plugin to activate and stops once none is left. A plugin that loops or crashes takes its group's worker down, not the other groups nor the server. Every plugin worker, in the server or the host, has a 512 MB heap limit.
- **main** stays thin: windows, OS integration, crash bookkeeping for safe mode, updates. It restarts a server that exits without reloading the window, whose memory holds drafts and unsaved edits; a server that stops before it was ready, or a fourth stop in a minute, makes it give up until the user presses Restart.
- **One RPC contract, several transports.** `packages/contracts` defines every request and stream once with Effect `Schema`. The renderer uses a `MessagePort`, the plugin host IPC, the CLI a unix socket. Every agent can reach the socket, so it serves only `CliSocketRpcs`: a new CLI command adds its RPC there. A handler that dies fails only its own request (`disableFatalDefects`).
- **Web pages** are `WebContentsView`s laid over the window by main ([ADR-0027](../adr/0027-a-web-page-is-a-view-of-the-desktop-app-laid-over-the-window-in-a-storage-shared-by-every-page-or-by-its-project.md)).
- **Dev builds** (`pnpm dev`) use `~/.ivin-dev` and start empty, so an agent running one never touches the user's sessions.
- **Agents' environment.** Every agent gets `IVIN_SESSION_ID` and `IVIN_SOCKET`, and `ivin` first on its `PATH`, so its commands apply to its own session. An app opened from the Dock has a bare `PATH`, so the server reads the login shell's. The user adds variables per harness in the settings (`claude.env`), and every process of that harness gets them from its next start: sessions, account usage, titles, model and command lists, version checks and updates. They win over ivin's own environment and the variables plugins add in `beforeSpawn`; what ivin sets wins over them, and the settings refuse `PATH` and `IVIN_` names. The provider reads its harness's folders with them too, so `CLAUDE_CONFIG_DIR` moves where ivin installs its skills and looks for session files.
- **Harnesses.** The server runs every harness it has a provider for, and each session on its own; one whose program is not installed refuses messages. `IVIN_HARNESS` limits the server to the harness it names: `scripted` replays a recorded transcript and spawns no agent, for tests and CI. The server reads each harness's installed and latest version, and updates one only when the user asks, with the harness's own update command. Releases and updates: [ADR-0013](../adr/0013-releases-are-unsigned-and-published-by-a-workflow-started-by-hand.md).

Vite+ (`vp`) is in beta: each tool keeps its own config, and `vp lint` and `vp fmt` get `-c <config>` because `vp` reads such options only from `vite.config.ts`. `ivin plugin check` runs the TypeScript 7 that ships for the file view, on a temporary `tsconfig.json` that extends the plugin's and adds the app's types to its `paths`. The terminal ([ADR-0021](../adr/0021-the-terminal-emulator-is-xterm-js-and-its-shell-runs-in-the-server-through-node-pty.md)) and TypeScript help ([ADR-0022](../adr/0022-the-file-view-gets-typescript-help-from-the-projects-tsgo-run-by-the-server.md)) run in the server.

## Modules

One module per term of the domain model, named the same in `contracts`, `server` and `ui` ([ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md), [ADR-0012](../adr/0012-server-modules-import-each-other-in-one-order.md)). What the design adds to the glossary, per module: [session](session.md), [worktree](worktree.md), [transcript](transcript.md), [annotation](annotation.md), [review comment](review-comment.md), [project](project.md), [tab](tab.md), [terminal](terminal.md), [file](file.md), [mini-app](mini-app.md).

Transcript events are written to SQLite as they stream, never re-read from the provider's files. Token deltas are not events: they are never stored, and the finished block is stored once under the id its streamed copy had. No test spawns a real agent.

## Responsiveness

- **Fine-grained state.** A list atom holds ids; each session, message and tool call is its own atom, so streaming re-renders one row.
- **Optimistic by default:** the atom updates at once and reconciles with the server's answer.
- **Frame-batched streaming.** Token deltas are coalesced per animation frame, and every 250 ms for a session that is not shown, because each frame recalculates the style of every running spinner; opening a session applies its waiting deltas before the first paint. Only the open Markdown block is re-parsed.
- **Lists drawn near the view only.** Trees are virtualised; the transcript keeps every loaded row in the page ([ADR-0026](../adr/0026-the-transcript-draws-every-loaded-row-and-the-browser-skips-those-away-from-the-view.md)).
- The renderer never holds a copy of whole collections: queries run in the server and stream.

## Performance and memory

- **Transcripts are paged, not loaded.** The renderer holds a window of pages around the viewport. Sent images are files beside the database, with a row each that keeps their session and number ([ADR-0005](../adr/0005-sent-images-are-files-served-to-the-window-by-the-desktop-app.md)).
- **Atoms die with their readers.** No `keepAlive` by default: only state the whole window shares (settings, the session list, plugin contributions, keybindings) and actions that must finish once started stay alive. The other exception is the transcript of a session with an open tab, so switching tabs is instant; off screen, it keeps only its last page, or the pages around the place it was left scrolled back to. What the window keeps per session (draft, folds, failures, the files' text) is dropped when the session's tab closes, except a draft with text and unsaved edits, and all of it when the session is archived or deleted.
- **Stopping an agent stops its process group**, so the shells and dev servers it started stop too.
- **Everything long-lived is scoped** to an Effect `Scope` or the plugin's `ctx`.
- **Bounded streams.** Each watcher of a server feed has its own bounded buffer that never makes the writer wait. A watcher whose buffer overflows has the buffer dropped, stays subscribed and gets the current state again: a slow renderer falls back to a snapshot instead of queuing events.
- **Stored rows are checked.** Every row read from SQLite is decoded with its contract schema, and a row that no longer matches is left out or shown with the bad fields empty: a request never fails on one bad row.
- **SQLite** runs in WAL with `synchronous = NORMAL`: a power cut can lose the last commits, never corrupt the file.
- **Polling** goes through one scheduler (`ctx.poll` for plugins), deduplicated per key and paused while the window is hidden.
- **Lazy loading.** A plugin's heavy code is loaded with `import()` when its slot first renders; the file view, diff view, settings, the terminal's xterm.js and CodeMirror's languages load on first use.

## Plugin system

A plugin is a folder: `package.json` (its `ivin` key is the manifest: id, halves, settings, views, permissions), `src/server.ts` and/or `src/ui.tsx`, compiled by the server on load. Folders load in order, a later `id` replacing an earlier one, except that an external plugin never replaces a built-in or user plugin, and a project plugin none of them: built-in (`plugins/`), user (`~/.ivin/plugins/`), external (`~/.ivin/external-plugins/`, installed from a git repository by the settings page or `ivin plugin install`, with its source beside it in `<id>.source.json`), project (`<repo>/.ivin/plugins/`, next to the `.code-workspace` file for a workspace).

- **Two halves.** A server half runs in a plugin worker, in the plugin host or, for a built-in plugin, in the server, and every `ctx` call that reaches the server crosses a thread boundary, so those calls are asynchronous, except `ctx.poll`, which registers with the server's scheduler and returns its stop function at once; `ctx.setInterval` runs in the worker. A UI half runs in the renderer. `react`, `react-dom` and `@ivin/plugin-api` come from the host, so there is one React instance. `@ivin/plugin-api` is the only package a plugin imports ([ADR-0014](../adr/0014-the-plugin-api-declares-its-own-types-and-one-hook-per-piece-of-data.md)); the host supplies the design-system components ([ADR-0002](../adr/0002-design-system-on-base-ui-and-css-custom-properties.md)).
- **Contributions.** A UI half contributes components to named slots, in `order`, and may `replace` a built-in one; when several replace one, all render. Transcript slots render once per loaded item and must stay cheap. Views are declared in the manifest and the app picks where they open ([ADR-0017](../adr/0017-a-plugin-declares-its-views-in-its-manifest-and-the-app-picks-where-a-view-opens.md)). A plugin may declare slots of its own, named after its id, that other plugins add to ([ADR-0038](../adr/0038-a-plugin-declares-slots-named-after-its-id-that-other-plugins-add-to.md)). `sidebar.body` and `tabBar.body` show only their first contribution.
- **Plugin styles.** A plugin may ship one stylesheet; the app wraps each contribution in an element marked with the plugin's id and limits the stylesheet to it with `@scope`, and `ivin plugin check` refuses raw colors, fonts and shadows ([ADR-0039](../adr/0039-a-plugin-styles-its-own-elements-with-one-stylesheet-limited-by-scope.md)).
- **Sharing.** Plugins declare no dependency on each other. They share through annotation kinds defined in `contracts`, methods, whose arguments ivin checks (`ctx.methods.call`, [ADR-0050](../adr/0050-a-plugin-offers-methods-whose-arguments-ivin-checks-and-whose-failures-carry-a-code.md)), and core services (git, `ctx.poll`, `ctx.exec`). The core knows no forge: `github` writes `pr` and `issue` annotations that `work-items` renders.
- **Spec.** `ivin plugin spec` is built when it runs, not kept in a file. The window sends its slot contributions to the server each time they change, and they are forgotten when its connection closes. Slot props are read from the `SlotProps` declarations by a small text scanner, since the packaged app ships the native `tsgo` and not the JavaScript TypeScript compiler; a built-in plugin's declarations are read when the app is built, since the app ships no plugin source.
- **Hot reload** swaps a half with no window reload. Rolldown does not type-check: `ivin plugin check <id>` does, and errors go to `ivin plugin logs <id>`.
- **`harness.beforeSpawn`** is on the spawn's critical path: hooks run in load order and their patches merge (a later plugin wins an env key); one that throws or exceeds 2 s is skipped with a warning in the session. A plugin event (`ctx.events.on`) is sent after what it reports is stored, and ivin waits for no answer ([ADR-0049](../adr/0049-plugins-and-mini-apps-listen-to-ivins-events-through-one-function-events-on.md)).

### Trust

A project plugin lives in the agent's working directory, so a file write could become code execution outside the harness's permissions. Trust is given to a content hash of the plugin directory, only in a trusted project: a change leaves the previous trusted version running and asks again with the diff. Full trust runs each change at once and lists it, except a change to the manifest's `permissions`, which asks again. A project plugin with a built-in, user or external plugin's id is refused under any trust level.

An external plugin follows the same rule with no full trust, its trust kept by plugin id instead of by project. The server fetches it with git, without prompts, into a hidden folder of `~/.ivin/external-plugins/` and moves it into place, so `update` leaves no state of an earlier version. The trust is given only through `plugin.trustExternal`, which the CLI socket does not serve. [ADR-0037](../adr/0037-an-external-plugin-runs-only-content-the-user-trusted-in-the-app.md). [ADR-0019](../adr/0019-a-project-plugin-runs-only-content-the-user-trusted-unless-the-project-has-full-trust.md), [ADR-0010](../adr/0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md).

There is no sandbox: plugins are local code chosen by the user, as in VS Code. A manifest's `permissions` list the `ctx` calls a plugin may make (`exec`, `harness`, `fetch`, `sessions`) and the protected methods of other plugins it calls (`methods`), and ivin refuses the others; they never limit its code ([ADR-0011](../adr/0011-a-plugin-declares-the-harness-exec-and-fetch-calls-it-makes.md)).

### Error isolation

| Failure                            | Containment                                                                                                                                                                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server half loops, blocks, exits or passes its worker's heap limit | its group's worker misses the server's heartbeat, or stops, and is replaced; the plugin that held it moves to quarantine (from `shared`) or is disabled, a built-in one only if it does so twice within 10 minutes or its worker cannot be stopped. A synchronous native call cannot be interrupted: after 3 s the host process is killed and its other groups are replaced; the `builtin` worker is abandoned instead, and built-in server halves stay off until ivin restarts |
| UI contribution throws in render   | its own error boundary in place of the slot, the error in the plugin's log                                                                                                                                                       |
| Core UI throws                     | a boundary shows the failure with Retry and Reload window; Retry keeps every atom, so drafts and unsaved edits stay                                                                                                              |
| UI contribution loops the renderer | not containable in-process: main sees the window unresponsive and reloads it with the plugins activated last disabled                                                                                                            |

**Quarantine.** A user or project plugin runs alone in its own worker for 10 minutes after a change to its files, so a fresh edit that blocks cannot take down the others.

**Safe mode** is the last resort. Main records each launch in `~/.ivin/launch.json`; a launch that finds one neither settled nor quit, or `--safe`, loads only built-in plugins. Plugins disabled by blame stay off across restarts (`~/.ivin/disabled-plugins.json`) until the user enables them.

### API stability

The plugin API version a plugin is built for is the range of `peerDependencies["@ivin/plugin-api"]`. It stays at `^0` until the MonoCode fork is replaced: the API breaks freely, shaped by porting real features, and built-in plugins are fixed in the same commit, so a breaking change shows up in our own code first. `@ivin/plugin-api` 1.0.0 is published at the switch; from then on the host refuses a plugin built for a newer major and warns on an older one.

## Agent-facing surface

- **Files.** `~/.ivin/` holds `settings.json` (JSONC), `keybindings.json`, `themes/`, `plugins/`, `logs/` and `run/ivin.sock`; `<repo>/.ivin/` holds project settings and plugins. An invalid file keeps the last valid version and reports the parse error (`ivin doctor`), except a theme, which gives forest and a message in Settings ([ADR-0052](../adr/0052-a-theme-is-a-json-file-of-colours-and-two-settings-choose-the-dark-and-the-light-one.md)). Edits go through `jsonc-parser` in place to keep the user's comments, and refuse a file that does not parse rather than rewrite it.
- **CLI.** `apps/cli` is a thin RPC client, one file per command. Every command takes `--help` and `--json`, exits 0, 1 (failed), 2 (invalid usage) or 3 (ivin not running), and defaults to `$IVIN_SESSION_ID`. The raw error stays in the server's log ([ADR-0004](../adr/0004-the-ui-writes-error-messages-and-the-server-logs-raw-errors.md)).
- **Skills.** The app installs `ivin-settings`, `ivin-plugin` and `ivin-app` (`apps/server/skills/`) into each harness at launch, overwriting only a folder with its `.installed-by-ivin` marker, and removes a retired skill's folder only when it has that marker.
- **MCP server.** `ivin mcp`, attached to every session, serves ivin's own tools, such as `link`, through the same RPCs as their `ivin` command (`ivin link`; `show_visual` has none, since it answers with a picture), then the plugins' agent tools; a plugin's method never takes a built-in tool's name. When the agent starts, the server gives it ivin's own instructions, then the `agentInstructions` of the manifests of the plugins that offer a tool, 4,000 characters in all: Claude Code cuts a longer text, so a plugin's instructions that do not fit are left out whole and logged.

# Review notes

What a change to ivin can break that `pnpm lint` and the tests do not show. The `code-review` skill reads this file.

The linter, the type-checker and the tests already run outside the review: run a test file only when reading cannot settle a finding.

- **Transcript rows.** The transcript draws every loaded row ([ADR-0026](../adr/0026-the-transcript-draws-every-loaded-row-and-the-browser-skips-those-away-from-the-view.md)), so work added per row (a hook, a subscription, a measure, a scan of the text) is paid on every row of every open session.
- **Plugins blocking the host.** A plugin's UI half runs on the window's thread, and its server half in a worker that the server replaces when it misses a heartbeat. Synchronous or unbounded work in either freezes the window or gets the plugin quarantined.
- **Plugin API.** Plugins outside the repo import `@ivin/plugin-api`: a removed or renamed export, hook, prop or slot breaks them with no error in this repo. At 0.x a break is allowed, but the PR names it ([ADR-0014](../adr/0014-the-plugin-api-declares-its-own-types-and-one-hook-per-piece-of-data.md)).
- **Stored data.** A changed contract schema meets rows stored by an older ivin: a new field needs a default, and a row that no longer decodes is dropped from what the user sees. A schema change is a new numbered migration, never an edit to a merged one.
- **Sessions and worktrees at once.** Several sessions run together, often in worktrees of the same repository. A read then a write across an `await` (a git command, a file under `~/.ivin`, a SQLite row) races with another session doing the same.
- **Server feeds.** A watcher of a server feed has a bounded buffer and, when it overflows, gets a snapshot instead of the events it missed. Code that needs to see every event is wrong.
- **Resources.** A process, watcher, subscription or timer opened outside an Effect `Scope` or a plugin's `ctx` outlives its session, tab or plugin.
- **Low-value tests.** Flag new or changed tests that violate `docs/conventions/README.md` ("Tests"): looks, copy, attributes, library defaults, trivial helpers or lookup maps, presentational components, or cases already tested at another layer (unless added for a bug fix).

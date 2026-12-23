# Code layout: `apps/server`

Reasons: [ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md). Rules shared with every package: [README](README.md).

```
apps/server/src/
  rpc/                  the entry point: `handlers/<subject>.ts` holds each subject's RPC handlers and
                        service Layers; `handlers.ts` and `handlers/services.ts` compose them all,
                        and `test-server.ts` mounts only the slices a test exercises
  modules/<subject>/
    rules/              pure and synchronous
    usecases/           Effect programs, one file per intention, the ports they declare,
                        and the stateful Layers that need no outside: feeds, locks, runs
    adapters/           the Layers that reach the outside: SQLite, child processes, file watchers, sockets
  shared/               ids, errors, what every subject reads
  start/                each process's first file: turns on Node's compile cache, then loads the file below
  plugin-host.ts        the plugin host process, built alone: relays between the server and its workers
  plugin-worker.ts      a worker thread of the host, built alone: loads a group's server halves
  plugin-running.ts     the buffer where a worker writes which plugin's code runs, read by the host
  main.ts               adds the configured Layers (paths, the harness, the database) and starts the server
```

- A use case takes its parameters first and its dependencies as services, and declares the port (an Effect service tag) it needs beside it in `usecases/`.
- Time comes in as a parameter or through `Clock`, so a rule never reads the clock.

## Module order

Reasons: [ADR-0012](../adr/0012-server-modules-import-each-other-in-one-order.md). A module imports only the modules below it, lowest first:

1. log, setting, theme, keybinding, plugin
2. skill, cli
3. project
4. worktree
5. transcript
6. annotation, review-comment
7. session
8. tab, terminal
9. file, server, language-server, onboarding, mini-app

Modules on the same line import none of each other; a port between two of them has its Layer built in `rpc/`, as `rpc/plugin-setting-declarations.ts` does for the plugin manifests `setting` reads. A module that needs one above it declares a port in its `usecases/`, and the module above provides its Layer, as `tab` does for `SessionTabs` and `ProjectTabs`, and `terminal` for `SessionTerminals`, `ProjectTerminals` and `OpenTerminals`. An adapter may read another module's tables when the port it implements asks about them: `AnnotationStore` answers whether a session or a project exists.

## Tests

- Everything but `rules/`: through the `rpc/` handlers, with an in-memory SQLite and the scripted `HarnessProvider`, never a real agent.
- A test file that spawns real processes (`git`) sets its own timeout with `vi.setConfig({ testTimeout })`, of about ten times its slowest test's duration when run alone, since the parallel suite slows it down. The global default stays, so a slow test elsewhere still fails.

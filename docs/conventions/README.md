# Code layout: rules every package follows

Reasons: [ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md).

Per package: [server](server.md), [harness](harness.md), [ui](ui.md), [plugins](plugins.md). The packages below have no layers and follow this file only.

## Modules

`src/modules/<subject>/`, one folder per term of the domain model, in the singular: `session`, `transcript`, `annotation`, `project`, `plugin`, `worktree`. A module is a thing; an act on it (sending, archiving) is a file inside it, and a feature (session PRs, the approval sheet) is a plugin. A subject has the same name in every package that handles it.

What belongs to no subject goes in `src/shared/`.

## Layers

| Layer | A file belongs here if a test of it… | In |
|---|---|---|
| `rules/` | calls it directly: no mock, no Layer, no `await` | every package with logic |
| `usecases/` | runs it with test Layers: no real process, file or database | server, a plugin's server half (a fake `ctx`) |
| `atoms/` | runs it in an atom registry with a fake RPC client, no component mounted | ui |
| `hooks/` | needs a mounted component | ui |
| `ui/` | needs a renderer | ui |
| `adapters/` | needs the real database, a process, a file, a socket or a browser API | server, harness, ui |

A layer exists only when it holds a file. Create a folder with its first file.

## Harnesses

Code outside `packages/harness/src/modules/<provider>/` names no harness: no harness name in copy or identifiers, no provider flag, tool name or file format, no harness-specific branch ([Principles](../architecture/README.md#principles), "No harness is special"). A harness's name and mark come from the UI's one harness table (`packages/ui/src/modules/session/rules/harnesses.ts`), its run options from its provider. Only `apps/server/src/main.ts`, which picks the provider, and old migrations name one.

## Imports

`pnpm lint` rejects an import that crosses the layers the wrong way. Between workspaces, a package imports only what its `package.json` declares, and nothing declares an app.

Not checked: `ui/` reads `hooks/` and `atoms/`, `hooks/` read `atoms/`. In the server, modules import each other in one order: [server](server.md#module-order).

## Files

- kebab-case.
- One name follows an intention through the code: `session/usecases/send-message.ts`, the `session.sendMessage` RPC, `session/atoms/send-message.ts`, `ivin session send`.
- No barrel: an import names its file. The file a package's `package.json` `exports` points to is the only one that re-exports.
- A module that outgrows its folders splits into `modules/<subject>/submodules/<part>/`, each with its own layers, never a second `modules/`.

## Tests

Beside the file they test, as `<file>.test.ts`. `rules/` are called directly; each package's file says how the other layers are tested.

A test is written for a behaviour that can break without anyone seeing it soon. None is written for:

- how the UI looks: a size, an alignment, a spacing, a colour, which icon or mark is drawn. The prototype and the app in use show it. A frame rate is the exception, in a `*.perf.test.tsx`.
- copy, a label, an attribute, a class name or a constant: the test would repeat the code.
- a trivial helper, a static lookup map or a presentational component with no interaction logic: a file in `rules/` or `packages/kit/` needs no test unless it holds logic that can break unseen.
- what a library does on its own, such as Base UI's focus and Escape or CodeMirror's default keys.
- a case a lower layer already tests. A rule's cases are tested in `rules/`; a layer above tests one of them, to prove it calls the rule.

A UI test covers what the user does and what it leads to: a key or a click, the server call it makes, what stays on screen when that call fails. A ticket's criterion about looks is checked in the app, not by a test.

A bug fix is the exception to the list above: it may come with a test of the case that broke, whatever the case, when the bug could come back unseen.

Setup that two test files need goes in a `test-<what>.ts` beside them, never copied. A test that needs a git repository copies one built once for its file (`apps/server/src/rpc/git-fixture.ts`).

The `node` test project puts a failing `claude` first on the PATH, so a test that spawns Claude Code puts its own fake before it. `IVIN_TEST_CLAUDE=1` runs against the installed CLI.

A test does not depend on timing: a browser test waits for what the user would see (`expect.element`, `expect.poll`), never for a fixed delay or a number of frames. Find the cause in the app or the test, never hide it with `--retry` or a longer wait.

While iterating, run the test files you touch. Run `pnpm test:changed` once, after the review's findings are fixed: it reaches every test that imports what you changed, and the CI runs the same set again.

On a pull request, the CI runs only the tests the changes reach through imports; a push to `main` runs them all. A test that fails only on `main` reads a file or a process its changed code does not import.

## Flat packages

No modules and no layers; one file per concern, kebab-case.

| Package | Holds |
|---|---|
| `apps/desktop` | Electron main and preload, packaging |
| `apps/cli` | the `ivin` binary, one file per command |
| `packages/contracts` | Effect `Schema`, the pure functions their checks call, and formats the window and the server both read, one file per subject |
| `packages/state` | atom families, optimistic writes, stream bridging, the RPC message-port protocols |
| `packages/plugin-api` | entry points `server.ts`, `ui.ts` and `editor.ts`: types and runtime shims, and the host's CodeMirror |

A flat package that grows logic of its own takes `src/modules/` and the layers above.

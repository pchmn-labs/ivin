# Code layout: `packages/ui`

Reasons: [ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md). Rules shared with every package: [README](README.md).

```
packages/ui/src/
  app/                  the entry point: window shell, layout, slot renderer; composes the modules' ui/
  modules/<subject>/
    rules/              pure
    atoms/              the subject's atoms, fed by RPC streams, and one Atom.fn per RPC mutation
    hooks/              what needs a mounted component: use- in the filename and in every export
    adapters/           browser APIs and stores outside the RPC: clipboard, local storage, drag and drop
    ui/                 components
  core/
    components/<name>/  design system: <name>.tsx, <name>.css
    theme/              what keeps the window's looping animations in phase
    server-client.ts    the shared RPC protocol and `rpcClient(group)` helper
    fake-server/        composable per-domain fake server slices for tests

packages/kit/src/
  <name>/               a primitive with no app state, which a mini-app also gets: <name>.tsx, <name>.css
  theme/                the --iv- tokens and base styles
  types.ts              the primitives' props, matching the plugin API's
```

A component goes in the kit when it needs no atom, hook or module of the window; it imports only React, Base UI, Phosphor and the kit's own files, because `ivin app create` copies the kit into a mini-app. The window imports it from `@ivin/kit`.

- An atom reaches the server through `rpcClient(group)` in `core/server-client.ts`, passing only the domain `RpcGroup` it calls.
- A mutation atom is named for the server use case it calls: `atoms/rename-session.ts` for `usecases/rename-session.ts`.
- A module has the server's name for the subject.
- A file that needs a mock to reach one of its functions holds two layers: split it.

## Styles

A component's styles live in a `.css` file beside it, a screen's in `modules/<subject>/ui/` too. A colour value is defined only in the kit's `theme/tokens.css` and in the themes of `@ivin/contracts`, so a theme can change every colour ([ADR-0002](../adr/0002-design-system-on-base-ui-and-css-custom-properties.md)). `pnpm lint` checks what a style may use; an exception goes in the linter's config and `tools/lint-rules/ui-styles.test.ts`.

## Tests

- `atoms/`: in an atom registry, composing only the fake server slices from `core/fake-server/` that the test needs.
- `hooks/` and `ui/`: Vitest browser mode, with the same composable fake server slices (or `makeFakeServer` in full-app tests), on the production build of React: the development build slows every render for warnings that fail no test.
- With no `act` in the production build, a browser test waits for what it checks (`expect.element`, `expect.poll`, `vi.waitFor`) and for what a key needs before sending it: `userEvent.keyboard` and `userEvent.tab` wait for nothing, unlike a click on a locator. What shows nowhere on screen is awaited in the app's atoms through `core/test-app-state.tsx`.
- `pnpm test:slow-react <file>` runs tests with React's work delayed, as on a slow machine, so a test that passes only when React is quick fails every time instead of once in a while on CI. CI runs both; run it on the test files you add or change.
- In browser tests, lazy components load before their first render and animations last 0 s, so loading on demand and motion are tested in `*.perf.test.tsx`.
- `*.perf.test.tsx` run on the build the app ships and fail below a frame rate, or when the work for one key takes longer than a frame; a test whose result depends on how fast frames come goes there too. CI runs them only on `main`: run `pnpm test:perf` before opening a pull request that touches a path they measure.
- A browser test that fails saves a capture of the page in `.vitest/attachments/failure-screenshots/<test file>/<test name>.png`, at the root of the checkout or worktree, not in `packages/ui/`.

## Loading on first use

A popup, menu or dialog loads its code the first time it is drawn, so the first screen's chunk holds only its trigger: `<name>.tsx` draws the trigger (`LazyPopup`, `LazyOnOpen`) and `<name>-popup.tsx` holds the Base UI parts. A new icon goes in `Icon`'s main-chunk or lazy map.

# Code layout: `packages/ui`

Reasons: [ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md). Rules shared with every package: [README](README.md).

```
packages/ui/src/
  app/                  the entry point: window shell, layout, slot renderer; composes the modules' ui/
  modules/<subject>/
    rules/              pure: no React, atom, RPC client or adapter
    atoms/              the subject's atoms, fed by RPC streams, and one Atom.fn per RPC mutation
    hooks/              what needs a mounted component: use- in the filename and in every export
    adapters/           browser APIs and stores outside the RPC: clipboard, local storage, drag and drop
    ui/                 components
  core/
    components/<name>/  design system: <name>.tsx, <name>.css, its test
    theme/              the --iv- tokens and base styles
    server-client.ts    the RPC client service
```

- An atom reaches the server through the RPC client service in `core/`, never through `adapters/`.
- A mutation atom is named for the server use case it calls: `atoms/rename-session.ts` for `usecases/rename-session.ts`.
- A module has the server's name for the subject.
- A file that needs a mock to reach one of its functions holds two layers: split it.

## Styles

- A component's styles live in a `.css` file beside it, with `iv-` classes and `--iv-` tokens only; no inline `style`. A screen in `modules/<subject>/ui/` does the same. The exceptions set a measured size as a custom property for a stylesheet to read: `core/components/resize-handle` (the size the user dragged, on its parent), `core/components/tree` (the room above and under the rows in view), `modules/session/ui/message-field` (the room above the field, which its completion sheet shrinks to), `modules/transcript/hooks/use-publish-scrollbar-width` (the transcript's scrollbar width, on the session view, for the composer's dock to centre on the transcript; it sets the property from a hook, so the lint cannot check it).
- A `var()` reads a `--iv-` token, or a variable the component library sets on its popups: `--available-height`, `--available-width`, `--transform-origin`, and the `--toast-*` ones of the notification stack.
- `modules/` and `app/` use the `core/components` controls, not a native `<button>`, `<input>`, `<select>` or `<textarea>`. The exceptions are the files whose controls no core component draws yet (the tabs, the project rail, the composer's triggers, the image thumbnails…), listed in the `.oxlintrc.json` override that turns `react/forbid-elements` off.

## Colour

Every colour is a `--iv-` token, or `color-mix()` on one, with two exceptions: a harness mark keeps its brand colour (in `core/components/harness-mark/harness-mark.css`), and an icon from a file icon theme (a `fileIcons` contribution, such as the `file-icons` plugin's) keeps its own colours.

## Checked by `pnpm lint`

The rules of Styles and Colour fail `pnpm lint` in `packages/ui/src`, test files left out: Stylelint checks the CSS (`.stylelintrc.json`), Oxlint the TSX (`.oxlintrc.json`), and `tools/lint-rules/ui-styles.test.ts` tests both. An exception goes in the config and its test, not only in this file.

## Tests

- `atoms/`: in an atom registry, with a fake RPC client.
- `hooks/` and `ui/`: Vitest browser mode, with the same fake RPC client, on the production build of React: the development build slows every render for warnings that fail no test.
- A browser test waits for what it checks (`expect.element`, `expect.poll`, `vi.waitFor`): the production build of React has no `act`, so `render` returns before the page is drawn.
- `test-speedups.ts` (browser setup): a `lazy` component loads before its first render, so no loading fallback shows (and a test cannot check that code loads only on demand), and CSS transitions and animations last 0 s. A test that checks motion goes in `*.perf.test.tsx`, which does not load it.
- `*.perf.test.tsx`: the same, on the build the app ships (with the React Compiler too, `vitest.perf.config.ts`), failing below a frame rate, or when one piece of work the app does for a key takes longer than a frame. A test whose result depends on how fast frames come, such as the transcript following its end or keeping its place while it scrolls, goes there too. They run one file at a time, after every other test. CI runs them after the merge, on `main`, not on a pull request: run `pnpm vp test run --project ui-perf` before opening one that touches a path they measure.
- A browser test that fails saves a capture of the page in `.vitest/attachments/failure-screenshots/<test file>/<test name>.png`, at the root of the checkout or worktree, not in `packages/ui/`.

## Loading on first use

A popup, menu or dialog loads its code the first time it is drawn, so the first screen's chunk holds only its trigger: `core/components/<name>/<name>.tsx` draws the trigger (`LazyPopup`) or mounts on `open` (`LazyOnOpen`), and `<name>-popup.tsx` holds the Base UI parts. Icons come from single-weight SVG files; a new one is added to `Icon`'s main-chunk or lazy map.

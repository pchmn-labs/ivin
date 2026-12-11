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

- A component's styles live in a `.css` file beside it, with `iv-` classes and `--iv-` tokens only; no inline `style`. A screen in `modules/<subject>/ui/` does the same. The exceptions set a measured size as a custom property for a stylesheet to read: `core/components/resize-handle` (the size the user dragged, on its parent), `core/components/tree` (the room above and under the rows in view) `modules/session/ui/message-field` (the room above the field, which its completion sheet shrinks to) `core/components/drag-reorder` (how far a dragged item and its neighbours move) and `modules/transcript/ui/message-decorations` (where a highlighted line, a message mark and their action sit in a message's row).
- A line of text too long for its place fades out at its cut end, through the `iv-cut-fade-*` keyframes of `core/theme/base.css` on a `scroll(self inline)` timeline, never with `text-overflow: ellipsis`. Text clamped to several lines (`line-clamp`) keeps its ellipsis.
- A `var()` reads a `--iv-` token, or a variable the component library sets on its popups: `--available-height`, `--available-width`, `--transform-origin`, and the `--toast-*` ones of the notification stack.
- `modules/` and `app/` use the `core/components` controls, not a native `<button>`, `<input>`, `<select>` or `<textarea>`. The exceptions are the files whose controls no core component draws yet (the tabs, the project rail, the composer's triggers, the committed changes' base field, the image thumbnails…), listed in the `.oxlintrc.json` override that turns `react/forbid-elements` off.

## Colour

Every colour is a `--iv-` token, or `color-mix()` on one, with three exceptions: a harness mark keeps its brand colour (in `core/components/harness-mark/harness-mark.css`), an icon from a file icon theme (a `fileIcons` contribution, such as the `file-icons` plugin's) keeps its own colours, and a forge label keeps its hue, at the lightness and chroma of the project hues (in `core/components/forge-label/forge-label.css`).

## Checked by `pnpm lint`

The rules of Styles and Colour fail `pnpm lint` in `packages/ui/src`, test files left out: Stylelint checks the CSS (`.stylelintrc.json`), Oxlint the TSX (`.oxlintrc.json`), and `tools/lint-rules/ui-styles.test.ts` tests both. An exception goes in the config and its test, not only in this file.

## Tests

- `atoms/`: in an atom registry, with a fake RPC client.
- `hooks/` and `ui/`: Vitest browser mode, with the same fake RPC client, on the production build of React: the development build slows every render for warnings that fail no test.
- The production build of React has no `act`: what React schedules is drawn some time after the step that caused it returns. `render` waits for the first draw and its effects (`test-render.tsx`, browser setup); after that, a browser test waits for what it checks (`expect.element`, `expect.poll`, `vi.waitFor`), and for what a key needs before sending it: `userEvent.keyboard` and `userEvent.tab` wait for nothing, unlike a click on a locator. When what the step needs shows nowhere on screen, such as the open sessions a click reads or a keybindings.json that arrived, the test waits for it in the app's atoms through `core/test-app-state.tsx`.
- `pnpm test:slow-react` runs the same tests with every task React schedules delayed by 40 ms (`test-slow-react.ts`), as on a slow machine. A test that passes only when React is quick fails there every time, where the plain run fails once in a while on CI. CI runs both; run it on the test files you add or change: `pnpm test:slow-react <file>`.
- After each test the browser setup (`test-frame-setup.ts`) clears `localStorage` and moves the pointer off the page, because test files share both.
- `test-speedups.ts` (browser setup): a `lazy` component loads before its first render, so no loading fallback shows (and a test cannot check that code loads only on demand), and CSS transitions and animations last 0 s. A test that checks motion goes in `*.perf.test.tsx`, which does not load it.
- `*.perf.test.tsx`: the same, on the build the app ships (with the React Compiler too, `vitest.perf.config.ts`), failing below a frame rate, or when one piece of work the app does for a key takes longer than a frame. A test whose result depends on how fast frames come, such as the transcript following its end or keeping its place while it scrolls, goes there too. They run one file at a time, after every other test. CI runs them after the merge, on `main`, not on a pull request: run `pnpm vp test run --project ui-perf` before opening one that touches a path they measure.
- A browser test that fails saves a capture of the page in `.vitest/attachments/failure-screenshots/<test file>/<test name>.png`, at the root of the checkout or worktree, not in `packages/ui/`.

## Loading on first use

A popup, menu or dialog loads its code the first time it is drawn, so the first screen's chunk holds only its trigger: `core/components/<name>/<name>.tsx` draws the trigger (`LazyPopup`) or mounts on `open` (`LazyOnOpen`), and `<name>-popup.tsx` holds the Base UI parts. Icons come from single-weight SVG files; a new one is added to `Icon`'s main-chunk or lazy map.

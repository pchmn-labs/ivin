# **NAME**

An ivin mini-app: a React page (`src/`) and a Hono backend (`server/app.ts`) that run as one Node process. ivin finds it through `app.json`, starts it, and shows its page in a tab.

## Two modes

- Normal: `node scripts/start.mjs`. Runs `vite build` only when `src/`, `index.html`, `vite.config.ts` or `package.json` is newer than `dist/`, then serves `dist/` and the API on `PORT`. Use it for a mini-app that stays running.
- Edit: `node scripts/edit.mjs`. Vite's dev server with the Hono app mounted on `/api`, on `PORT`: a change to the page reloads it, a change to `server/app.ts` shows on the next request. It costs more memory than normal mode.

ivin sets `PORT`, the port the run had last time when it is free, and opens `http://127.0.0.1:$PORT`. Outside ivin, both default to 5173. The page calls its backend with relative URLs (`/api/...`).

## Rules

- ivin runs the scripts with Electron's Node (`ELECTRON_RUN_AS_NODE=1`). A native Node module built for another Node does not load: do not add one. For a database use `node:sqlite`.
- The page draws with `@ivin/kit` (copied in `lib/ivin-kit/`, linked from `package.json`): ivin's own components (`Button`, `Select`, `Menu`, `Dialog`, `ListRow`…) and its `--iv-*` tokens, from `@ivin/kit/styles.css`. `src/styles.css` holds only the page's layout, in tokens. The `ivin-app` skill says which component to use for what.
- `lib/ivin-kit/` is a copy of ivin's kit: change the page's look in `src/`, not there.
- Backend routes go in `server/app.ts` under `/api`. ivin runs `pnpm install --frozen-lockfile` when `pnpm-lock.yaml` changes, and never rewrites it: after editing `package.json`, regenerate the lockfile with `pnpm install`.
- `app.json` fields: `display` is `page`, `window` or `background`; `permissions` and `commands` list what the mini-app asks of ivin. A change to `permissions` asks the user again.
- Keep data in `dataDir` from `server/app.ts`: the folder `IVIN_APP_DATA_DIR` names, which ivin keeps across starts outside this folder; `.data/` outside ivin. A file written here changes the mini-app's content, which a project asks the user to trust again.
- Check types with `pnpm typecheck`.

## The channel to ivin

Each run gets `IVIN_APP_SOCKET` and `IVIN_APP_TOKEN`, and `@ivin/app` (copied in `lib/ivin-app/`, linked from `package.json`) connects to them. `server/app.ts` shows it: `notify`, `proposeToComposer` (the page's button, which never sends), `onCommand`, `onThemeChanged`; `lib/ivin-app/index.ts` declares the rest. Outside ivin, `insideIvin` is false and every call rejects with code `-32010`; nothing else changes.

- Each call needs its permission in `app.json`, listed by group as `{ "sessions": ["read", "send"] }`; `lib/ivin-app/index.ts` names each call's. A call whose permission `app.json` lacks rejects with `IvinError` code `-32003`. `theme.changed` needs none.
- A command `{ id, title }` in `commands` is the ivin command `app.<folder>.<id>` while the mini-app runs: the palette lists it, `ivin run app.<folder>.<id> [--args '<json>']` runs it, and `onCommand(id, handler)` answers it within 10 s. Try `greet`.
- `/api/theme` streams ivin's theme (the `--iv-*` tokens, `surface`, `colorScheme`) to the page, which applies it.
- `server/app.ts` keeps its connection on `globalThis`, because edit mode reloads that file on each request, and registers its command handlers at each load so an edit replaces them.

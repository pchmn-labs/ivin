# **NAME**

An ivin mini-app: a React page (`src/`) and a Hono backend (`server/app.ts`) that run as one Node process. ivin finds it through `app.json`, starts it, and shows its page in a tab.

## Two modes

- Normal: `node scripts/start.mjs`. Runs `vite build` only when `src/`, `index.html`, `vite.config.ts` or `package.json` is newer than `dist/`, then serves `dist/` and the API on `PORT`. Use it for a mini-app that stays running.
- Edit: `node scripts/edit.mjs`. Vite's dev server with the Hono app mounted on `/api`, on `PORT`: a change to the page reloads it, a change to `server/app.ts` shows on the next request. It costs more memory than normal mode.

ivin sets `PORT` to a free port and opens `http://127.0.0.1:$PORT`. Outside ivin, both default to 5173. The page calls its backend with relative URLs (`/api/...`).

## Rules

- ivin runs the scripts with Electron's Node (`ELECTRON_RUN_AS_NODE=1`). A native Node module built for another Node does not load: do not add one. For a database use `node:sqlite`.
- `src/styles.css` holds ivin's `--iv-*` tokens, copied once: style with them to match ivin. They follow the system's light or dark appearance.
- Backend routes go in `server/app.ts` under `/api`. `pnpm install` runs when `pnpm-lock.yaml` changes: after editing `package.json`, regenerate the lockfile with `pnpm install`.
- `app.json` fields: `display` is `page`, `window` or `background`; `permissions` and `commands` list what the mini-app asks of ivin. A change to `permissions` asks the user again.
- Check types with `pnpm typecheck`.

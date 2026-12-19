---
name: ivin-app
description: Write, change or debug an ivin mini-app: a folder with an `app.json`, a web page and a Node backend that ivin runs beside its window. Use when the user asks for a small tool, dashboard or page that runs beside ivin, when a folder has an `app.json`, or when an `ivin app` command fails.
---

# Writing an ivin mini-app

A mini-app is a folder with `app.json`, a page and a backend. ivin starts it, finds its port and shows its page in a tab.

## User or project

- A project mini-app lives in `.ivin/apps/<name>/` of the project, next to the `.code-workspace` file for a workspace project. Only that project lists it, it is committed with the project, and the user trusts each version before it runs. Make one for a tool about this project: its data, its scripts, its team.
- A user mini-app lives in `~/.ivin/apps/<name>/`. Every project lists it and it runs without a trust question. Make one for a tool of the user's own that has nothing to do with one project. Its `listSessions` and `onSessionStatusChanged` cover every open project.

When the user does not say which, ask.

## The loop

1. `ivin app create <name>` writes the template into the current project; `--user` writes it into `~/.ivin/apps/`; `--bare` leaves out ivin's look (see "The page's look"). `<name>` is lowercase letters, digits and single dashes. Skip it to change an existing mini-app.
2. `ivin app start <name>` starts it and returns once its page answers, printing its address (`--json` gives `port` and `url`); a failed start prints the last lines of its output. A first start runs `pnpm install` and can take a few minutes. `ivin app restart <name>` stops it and starts it again, after a change to `server/app.ts` in normal mode. `ivin app stop <name>` stops it.
3. Check the page: open the address in a browser tool when the session has one, to read it and click through it, or take a screenshot of ivin with the page in a tab with the `launch-ivin` skill when the session has it. A start that succeeds proves only that the port answers.
4. `ivin app logs <name>` prints the process's output (`--follow` keeps reading).
5. `ivin app list` shows the mini-apps of the project and of `~/.ivin/apps/`, with their runs.

Every command takes `--json`. ivin runs `pnpm install --frozen-lockfile` before a start when `pnpm-lock.yaml` changed, and never rewrites it: after editing `package.json`, run `pnpm install` in the folder to regenerate it.

## The files

```
app.json              the manifest
package.json          dependencies; `pnpm typecheck` checks types
server/app.ts         the backend: a Hono app, routes under /api
src/app.tsx           the React page; src/styles.css its layout
lib/ivin-app/         the @ivin/app SDK, copied in and linked from package.json
lib/ivin-kit/         @ivin/kit, ivin's components and --iv-* tokens, copied in (not with --bare)
scripts/start.mjs     normal mode
scripts/edit.mjs      edit mode
README.md             how to change the mini-app, for the next agent
```

`app.json`:

```json
{
  "name": "demo",
  "icon": "layout-dashboard",
  "description": "What it does.",
  "display": "page",
  "accent": "hue-1",
  "start": "node scripts/start.mjs",
  "edit": "node scripts/edit.mjs",
  "permissions": ["notify", "composer.propose"],
  "commands": [{ "id": "greet", "title": "Say hello" }]
}
```

- `display`: `page` (a tab, held while open), `window` (its own window) or `background` (no page, runs until stopped).
- `accent` (optional): one of the six project hues, `hue-0` to `hue-5`. The page takes it as its accent in place of yew green, and the mini-app's tile (card, tab, window) takes the same hue. Without it, the page keeps yew green and the tile takes a hue chosen from the folder. A change applies while the mini-app runs.
- `start` and `edit`: the commands that run the mini-app, in its folder. ivin sets `PORT` and opens `http://127.0.0.1:$PORT`. A run gets the port it had last time when that port is free, so the page keeps its `localStorage`; never rely on it for data that matters.
- `permissions` and `commands`: see "The channel".

## The page's look

A mini-app looks like ivin by default: the template draws its page with `@ivin/kit`, the components of ivin's window (`Button`, `Select`, `Menu`, `Dialog`, `ListRow`…) with ivin's stylesheet, following ivin's theme, light or dark, Flat or Relief. Before writing or changing its page, read [STYLE.md](STYLE.md): the rules for a page that looks like ivin and which component to use for what.

When the user asks for a style of their own, a framework of their own or a look unlike ivin, create the mini-app with `--bare`: its page has neither the kit nor ivin's stylesheet. The user's style then wins over every rule of STYLE.md. To drop the kit from an existing mini-app, remove `lib/ivin-kit/`, its `package.json` entries (`@ivin/kit`, `@base-ui/react`, `@phosphor-icons/core`) and its imports, and rewrite `src/styles.css`, whose `var(--iv-*)` values come from the kit; then run `pnpm install`.

## Two modes

- Normal (`start`): `node scripts/start.mjs` runs `vite build` only when `src/`, `index.html`, `vite.config.ts` or `package.json` is newer than `dist/`, then serves `dist/` and the API. For a mini-app that stays running.
- Edit (`edit`): `node scripts/edit.mjs` runs Vite's dev server with the backend mounted on `/api`, from a session's working folder. A page change reloads the page; a change to `server/app.ts` shows on the next request. It costs more memory than normal mode.

## Data

Keep the mini-app's data in the folder `IVIN_APP_DATA_DIR` names: ivin keeps it across starts, outside the mini-app's folder, and removes it with the mini-app. Each run has its own, so a worktree's copy does not share the checkout's data. A file written in the mini-app's own folder changes its content, and a project mini-app then asks the user to trust it again. The template's `server/app.ts` exports it as `dataDir`.

## Trust

A project's mini-app runs only in a trusted project folder, and asks the user again whenever its content changes. A change to `permissions` asks again, in edit mode too. Edit mode in the project's checkout adopts the agent's other changes without asking. A user mini-app in `~/.ivin/apps/` is the user's own.

## The channel to ivin

Each run gets `IVIN_APP_SOCKET` and `IVIN_APP_TOKEN`. The SDK `@ivin/app` (`lib/ivin-app/index.ts`: read its declarations for the exact shapes) connects to them:

```ts
import { connectToIvin } from "@ivin/app"

const ivin = connectToIvin() // one connection per process
await ivin.notify("Done.")
```

- `notify(message)` needs the permission `notify`; `proposeToComposer(text, { sessionId? })` needs `composer.propose` and puts the text in a session's composer without sending it (without `sessionId`: the project's most recently active session with an open tab) and resolves with `{ sessionId }` once ivin has handed the text to its window; `listSessions()` needs `sessions.list`.
- `onThemeChanged(handler)` needs no permission: it gives ivin's theme (`tokens` of `--iv-*`, `surface`, `colorScheme`) now and at each change. The default template's page applies it with `style.setProperty`; a `--bare` page does not.
- `onSessionStatusChanged(handler)` reports the project's session status changes; it needs `sessions.list`, without which no event comes.
- A command `{ id, title }` in `commands` (an `id` of letters, digits, `-` and `_`) becomes the ivin command `app.<folder name>.<id>` while the mini-app is connected: the palette lists it and `ivin run app.<folder>.<id> [--args '<json>']` runs it. Answer it with `onCommand(id, handler)`; ivin fails it after 10 seconds without an answer.
- Outside ivin `insideIvin` is false, no handler is called and each call rejects with an `IvinError` of code `-32010`: the mini-app still runs under `node scripts/start.mjs`.
- `IvinError.code`: `-32003` a permission `app.json` does not list, `-32001` a wrong token.
- Edit mode reloads `server/app.ts` on each request: keep the `connectToIvin()` result on `globalThis`, as the template does, so a reload never opens a second connection, and call `onCommand` at each load, outside that guard, so an edited handler replaces the old one. In edit mode the connection opens with the first `/api` request, so the commands show once the page has loaded.

## Native modules

ivin runs the process with Electron's Node (`ELECTRON_RUN_AS_NODE=1`), so a native module built for Node's ABI fails to load: not supported. For a database use `node:sqlite`. `.ts` files run as they are, with types stripped: write erasable TypeScript.

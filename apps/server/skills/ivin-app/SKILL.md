---
name: ivin-app
description: Write, change or debug an ivin mini-app: a folder with an `app.json`, a web page and a Node backend that ivin runs beside its window. Use when the user asks for a small tool, dashboard or page that runs beside ivin, when a folder has an `app.json`, or when an `ivin app` command fails.
---

# Writing an ivin mini-app

A mini-app is a folder with `app.json`, a page and a backend. ivin starts it, finds its port and shows its page in a tab.

## Before creating or changing one

Run `ivin app list --json` first. It lists the mini-apps of the project and of `~/.ivin/apps/`, each with its `description` and `folder`. When one already does what the user asks, or most of it, extend that one instead of creating another, and tell the user which one you changed.

Then, for a new one, ask the user, in one round of questions, each of these that their request does not answer:

- User or project: see below.
- Display: in a tab (`page`), in its own window (`window`), or with no page (`background`).
- Colour: one of the six project hues for `accent` (`hue-0` green, `hue-1` blue, `hue-2` ochre, `hue-3` purple, `hue-4` terracotta, `hue-5` teal), or none to keep the accent of ivin's theme (yew green by default).

## User or project

- A project mini-app lives in `.ivin/apps/<name>/` of the project, next to the `.code-workspace` file for a workspace project. Only that project lists it, it is committed with the project, and the user trusts each version before it runs. Make one for a tool about this project: its data, its scripts, its team.
- A user mini-app lives in `~/.ivin/apps/<name>/`. Every project lists it and it runs without a trust question. Make one for a tool of the user's own that has nothing to do with one project. Each project that opens it gets its own run, which acts in that project only; a `background` one runs once for every open project.

## The loop

1. `ivin app create <name>` writes the template into the current project; `--user` writes it into `~/.ivin/apps/`; `--bare` leaves out ivin's look (see "The page's look"). `<name>` is lowercase letters, digits and single dashes. Skip it to change an existing mini-app.
2. `ivin app start <name>` starts it and returns once its page answers, printing its address (`--json` gives `port` and `url`); a failed start prints the last lines of its output. A first start runs `pnpm install` and can take a few minutes. `ivin app restart <name>` stops it and starts it again, after a change to `server/app.ts` in normal mode. `ivin app stop <name>` stops it.
3. Check the page: open the address in a browser tool when the session has one, to read it and click through it, or take a screenshot of ivin with the page in a tab with the `launch-ivin` skill when the session has it. A start that succeeds proves only that the port answers.
4. `ivin app logs <name>` prints the process's output (`--follow` keeps reading).
5. `ivin app list` shows the mini-apps of the project and of `~/.ivin/apps/`, with their description and runs.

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
  "permissions": { "notify": ["show"], "composer": ["propose"] },
  "commands": [{ "id": "greet", "title": "Say hello" }]
}
```

- `display`: `page` (a tab, held while open), `window` (its own window) or `background` (no page, runs until stopped; a user mini-app that is `background` runs once and acts in every open project).
- `accent` (optional): one of the six project hues, `hue-0` to `hue-5`. The page takes it as its accent in place of the theme's, its backgrounds, borders and text are tinted from it too, and the mini-app's tile (card, tab, window) takes the same hue. Without it, the page keeps the theme's accent and the tile takes a hue chosen from the folder. A change applies while the mini-app runs.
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

Each run gets `IVIN_APP_SOCKET`, `IVIN_APP_TOKEN` and `IVIN_APP_PROJECT`, the project it acts in (absent when it acts in every open project). The SDK `@ivin/app` (`lib/ivin-app/index.ts`: read its declarations for the exact shapes) connects to them:

```ts
import { connectToIvin } from "@ivin/app"

const ivin = connectToIvin() // one connection per process
await ivin.notify("Done.")
```

The SDK offers what a plugin's server `ctx` offers, less `exec`, `fetch` and `harness` (the process runs programs and reaches hosts itself). `permissions` in `app.json` lists the calls by group, and each call needs its `group.call`:

- `notify: ["show"]`: `notify(message)`.
- `composer: ["propose"]`: `proposeToComposer(text, { sessionId? })` puts the text in a session's composer without sending it (without `sessionId`: the most recently active session with an open tab, else the most recently active session) and resolves with `{ sessionId }`.
- `sessions: ["read"]`: `sessions.list()` and `sessions.get(id)`, each session whole with `lastActivityAt`, `started` and `tabOpen`; the `session.` events.
- `sessions: ["send"]`: `sessions.send(sessionId, text)` sends the text to the agent; while its turn runs, the message waits as one from the composer.
- `sessions: ["create"]`: `sessions.create({ projectPath?, text?, workingFolder? })` opens the session's tab at the end of the project's bar and resolves once it exists; `text` is its first message. `projectPath` defaults to the mini-app's project.
- `tabs: ["read"]`: the `tab.` events.
- `transcript: ["read"]`: `transcript.getEvent(id)`, `transcript.listEvents(sessionId, options?)` and `transcript.event`.
- `annotations: ["read"]` and `["write"]`: `annotations.list`, `listAll`, and `add`, `remove` in the namespace `app.<folder name>`, on targets of the mini-app's project; `["read"]` also gives the `annotation.` events.
- `approvals: ["request"]`: `approvals.request(sessionId, { title, detail?, choices })`, shown in the session's transcript while its turn runs; it resolves with null when the turn ends first or, asked from an agent tool's handler, when the agent cancels that call.
- `methods: ["call"]`: `methods.call(id, args?)` calls a plugin's method (`ivin plugin methods` lists them) or runs a mini-app's command; the window's own commands are not reachable. A protected method, which `ivin plugin methods` marks, also needs its full id beside `"call"`: with `"methods": ["call", "github.query"]`, `methods.call("github.query", { projectPath, query })` reads GitHub with the project's account. `projectPath` must be a project the run acts in. Otherwise, or without the id, the call fails with the `methodCode` `not_permitted`.
- No permission: `onThemeChanged(handler)` gives ivin's theme (`tokens` of `--iv-*`, `surface`, `colorScheme`) now and at each change; the default template's page applies it with `style.setProperty`; a `--bare` page does not.

`events.on(name, handler)` listens to an event and returns a function that stops the handler, which receives one object:

| Event | Object |
|---|---|
| `session.created`, `session.started` (its first message is stored), `session.archived`, `session.restored` | `{ session }` |
| `session.changed` | `{ session, previous }` |
| `session.statusChanged` | `{ sessionId, title, status, projectPath }` |
| `session.deleted` | `{ sessionId }` |
| `tab.opened`, `tab.closed` | `{ tab }` |
| `transcript.event` | `{ session, event }` |
| `annotation.changed` (added, or its data changed) | `{ annotation, previous }`, `previous` null for a new one |
| `annotation.removed` | `{ annotation }`, as it was |

`events.on("transcript.event", { type: "tool_call" }, handler)` gets the transcript events of one type only: use it rather than testing `event.type`, since ivin then sends no other. An event can be missed, while the mini-app is not connected or when too many wait: a mini-app that needs the exact state reads it when it starts, with `sessions.list()`, after it called `events.on`.

To read what a session already holds, `transcript.listEvents(sessionId, { type?, after?, limit? })` resolves with `{ events, next }`: a page of its past events in order, shortened as those of `transcript.event` (`getEvent` gives the whole one). Pass `next` as `after` for the next page, until it is null; a page holds at most 100 events, and fewer when they are large. A `tool_call` event has the `kind` of its tool (`command`, `read`, `edit`, `search`, `skill`, `agent`, `todo`, `other`), so test it rather than tool names, which differ per harness. To read the past then follow new events without missing or repeating one, listen first, read every page, and skip the ids already seen:

```ts
import type { IvinTranscriptEvent } from "@ivin/app";

const seen = new Set<string>();
const take = (event: IvinTranscriptEvent) => {
  if (seen.has(event.id)) return;
  seen.add(event.id);
  if (event.kind === "edit") show(event);
};
events.on("transcript.event", { type: "tool_call" }, ({ event }) => {
  if (event.sessionId === sessionId) take(event);
});
let after = null;
do {
  const page = await transcript.listEvents(sessionId, { type: "tool_call", after });
  page.events.forEach(take);
  after = page.next;
} while (after !== null);
```

A new event can come before an older one of a page: sort by `event.sequence` when the order matters. Do not keep `after` across restarts, and tell events apart by `id`, never by `sequence`: a turn the user interrupts early leaves the transcript, and its sequences are used again.

`listEvents` rejects for a session outside the mini-app's projects, and reads an archived one.

The `annotation.` events cover the annotations of every plugin, mini-app and the CLI, on sessions and projects: `annotation.ns` says who wrote it. `events.on("annotation.changed", { kind: "pr" }, handler)` gets one kind only, with its data typed for `pr`, `issue` and `citation`. A pull request linked to three sessions sends one event per annotation, so at least three: group them by `annotation.data.url`. Writing a `pr`, `issue` or `citation` again with the same data sends nothing; any other kind has no key, so each write adds an annotation and sends an event, and a handler that writes the kind it listens to would loop. Deleting a session sends `annotation.removed` for each annotation it had.

Every call and event covers the mini-app's project only. A handler without its permission gets no event, and the refusal is printed to the process's output.

A command `{ id, title }` in `commands` (an `id` of letters, digits, `-` and `_`) becomes the ivin command `app.<folder name>.<id>` while the mini-app is connected: the palette lists it and `ivin run app.<folder>.<id> [--args '<json>']` runs it. Answer it with `onCommand(id, handler)`, whose handler gets `(args, { signal })`; ivin fails it after 10 seconds without an answer. With `description` and `input` (the JSON schema of its arguments) it is also a tool of the agent of each session in the run's project, every open project's for a `background` user mini-app, with no time limit; `signal` aborts when the agent cancels the call. A tool, a hook or an event answers only while the mini-app runs: make one that must always answer `background`.

- Outside ivin `insideIvin` is false, no handler is called and each call rejects with an `IvinError` of code `-32010`: the mini-app still runs under `node scripts/start.mjs`.
- `IvinError.code`: `-32003` a permission `app.json` does not list, `-32001` a wrong token. When `methods.call` failed, `methodCode` says why (`not_found`, `invalid_args`, `not_permitted`, `timed_out`, `failed` or a code of the method's own) and `details` holds the method's JSON details.
- Edit mode reloads `server/app.ts` on each request: keep the `connectToIvin()` result on `globalThis`, as the template does, so a reload never opens a second connection, and call `onCommand` at each load, outside that guard, so an edited handler replaces the old one. In edit mode the connection opens with the first `/api` request, so the commands show once the page has loaded.

## Native modules

ivin runs the process with Electron's Node (`ELECTRON_RUN_AS_NODE=1`), so a native module built for Node's ABI fails to load: not supported. For a database use `node:sqlite`. `.ts` files run as they are, with types stripped: write erasable TypeScript.

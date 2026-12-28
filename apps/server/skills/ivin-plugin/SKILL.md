---
name: ivin-plugin
description: Write, change or debug an ivin plugin: a TypeScript folder in `~/.ivin/plugins/` that adds to ivin's window (the app this session runs in) or runs code beside it. Use when the user asks to add a panel, a command, a keybinding, a file icon or an editor extension to ivin, to change what a plugin of theirs does, or when `ivin plugin logs` or `ivin plugin check` reports a problem.
---

# Writing an ivin plugin

A plugin is a folder in `~/.ivin/plugins/<folder>/`. ivin compiles it when it loads and again each time a file in it changes, with no build step and no window reload: the window keeps its open tabs and drafts.

## Before you start

Run `ivin plugin spec --json` first. It reads the running app and prints the plugins with their state, description and folder; every slot, the app's and those active plugins declare, with the type of its props, its comment and the contributions the window shows in it (their `id` is what `replaces` takes, such as `tool-calls/default` or `default-sidebar/sidebar.body`; `contributions` is null while no window is connected); the plugins' methods; and the paths of the `@ivin/plugin-api` declaration files. `--slots` prints only the slots, `--plugin <id>` only what concerns one plugin.

When a plugin listed there already does what the user asks or most of it, change that plugin instead of writing a new one: edit a user plugin in its folder, and copy an external plugin into `~/.ivin/plugins/` first (see "A plugin from a git repository").

## The loop

1. `ivin plugin new <id>` creates the folder with a working plugin (skip it to change an existing plugin). `<id>` is lowercase letters, digits and dashes.
2. Edit the files. ivin reloads the plugin by itself within a second.
3. `ivin plugin check <id>` prints the type errors, `file(line,column): error TSxxxx: message`, and exits 1 when there is one. A type error does not stop the plugin from loading, so run it after each edit.
4. `ivin plugin logs <id>` prints what the plugin logged: its `console` output, an error it threw, a compile error, a line per reload with its type errors. Oldest first, each with its time.
5. `ivin plugin reload <id>` forces a reload when you need one without an edit. `ivin plugin list` shows each half as `active`, `failed`, `disabled` (ivin stopped it for blocking the plugin host) or `none`, and a server half's worker: `builtin`, `shared`, or `quarantine:<id>`, a worker of its own where a user or project plugin runs for 10 minutes after its latest edit or reload, or after it blocked or stopped the shared worker. It ends with the projects the plugin is on in: `ivin plugin disable <id> --project <path>` and `ivin plugin enable <id> --project <path>` change them for a built-in or user plugin, and a project plugin is on in the projects that ship it.
6. `ivin run <method> --args '<json>'` calls a plugin's method and prints its result: test the server half with it, without the window.

Every command takes `--json`. A failed compile keeps the previous version running: read the log to see why the new one did not load.

## A plugin from a git repository

`ivin plugin install <git-url> [--path <subfolder>] [--ref <branch|tag|commit>]` installs someone else's plugin as an external plugin, in `~/.ivin/external-plugins/<id>/`, not in `~/.ivin/plugins/`. git runs with the user's config and credentials and fails instead of asking for a password. The plugin does not run until the user trusts it in the ivin app, which shows its permissions; after `ivin plugin update <id>` the version trusted before runs until the user trusts the new one. No command trusts it: tell the user to answer in the app. `ivin plugin uninstall <id>` removes it but keeps its `ctx.dataDir`. `ivin plugin list` shows it as `external`, with its source and commit. Do not edit its files: `update` overwrites them, and each edit waits for the user's trust. To change it, copy it into `~/.ivin/plugins/` under another id.

## The files

```
package.json    the manifest is its `ivin` key
tsconfig.json   written by `ivin plugin new`; resolves `@ivin/plugin-api` to ivin's types
README.md       what the plugin does, for the next agent that edits it
src/ui.tsx      the UI half, runs in the window
src/server.ts   the server half, runs in the plugin host process
```

```json
{
  "name": "ivin-plugin-demo",
  "ivin": { "id": "demo", "name": "Demo", "ui": "src/ui.tsx", "server": "src/server.ts" }
}
```

`ivin.id` and at least one of `ivin.ui` and `ivin.server` are required. The id may not be `session`, `tab`, `transcript`, `setting` or `annotation`, which start the names of ivin's own events. A plugin with the id of a built-in plugin replaces it. Further `ivin` keys: `description` (one line saying what the plugin does, which `ivin plugin list` shows; without it, the top-level `description` of `package.json`), `settings` (each setting has a `type` of `boolean`, `number`, `string` or `list`, a `default`, a `title` and a `description`, and a `string` may list its allowed `values`; a `list` declares its items' fields under `items`, each with a `type` of `boolean`, `number` or `string`, a `title`, optional `values`, `"format": "regex"` for a string the settings page checks as a JavaScript regex, and on such a field `tryLabel`, the label of a field above the list that marks the first item matching what the user types; the list's `itemName` (such as `"rule"`) names one item in the page's buttons, and its `default` is a list of such objects; read and written with `ivin settings`, as `<id>.<key>`) `settingsSection` (one of `sessions`, `appearance`, `files`, `views`, `storage`, `updates` or `commandLine`: the settings page shows the plugin's settings in that section of the app rather than in an entry of its own under Plugins), `icon` (an icon name for that entry, such as `globe`), `views` (see "Views"), `permissions` (see "Permissions"), `protectedMethods` and `agentInstructions` (see "Methods"), `slots` and `style` (see "Slots of your own" and "A stylesheet").

Imports: relative files, `react`, `react-dom`, `@ivin/plugin-api/ui`, `@ivin/plugin-api/server` and `@ivin/plugin-api/editor` are the only ones that need nothing. Any other package goes under `dependencies` in `package.json`, then `ivin plugin lock <id>` writes the `pnpm-lock.yaml` ivin installs from; a plugin with dependencies loads only with a lockfile that matches them. Run it after each change to the dependencies. The plugin's own sources go in `src/`; put one component per file in `src/ui/`, one hook per file in `src/hooks/` and pure logic in `src/rules/`, and keep `ui.tsx` to `activate`.

## The UI half

```tsx
import { defineUi } from "@ivin/plugin-api/ui";

export const activate = defineUi((ctx) => {
  ctx.slots.add("sidebar.bottom", Hello);
  ctx.commands.register("demo.hello", {
    title: "Say hello",
    run: () => ctx.notify({ kind: "info", message: "Hello" }),
  });
  ctx.keybindings.add({ key: "mod+shift+h", command: "demo.hello" });
});
```

`activate(ctx)` registers everything the plugin adds, right away. A reload removes what the old version registered before the new one registers its own. Heavy code (a panel, an overlay) goes in another file loaded with `import()` from the slot's component.

- `ctx.slots.add(slot, Component, { order, name, replaces, tool, title, badge, icon, command })`: a React component for a slot. A contribution is named `<id>/<name>`; `replaces` takes over a built-in one (a `transcript.toolCall` renderer for `Bash` sets `tool: "Bash"` and `replaces: "tool-calls/default"`).
- Slots: `SlotProps` in `@ivin/plugin-api/ui` lists every slot, the props its component gets, and where it renders; `ivin plugin spec --slots` prints them with those active plugins declare. The transcript ones (`transcript.message`, `transcript.toolCall`, `transcript.turnEnd`, `transcript.approval`, `transcript.question`) render once per item: keep them cheap; `transcript.sessionExchange` draws the messages exchanged with one other session, which do not reach `transcript.message`; `transcript.turnEnd`'s `isLast` is true only under the session's last turn. Around the rows, every slot gets `{ sessionId }`: `transcript.top` and `transcript.bottom` are bands outside the scroll, under the session header and above the composer; `transcript.start` and `transcript.end` scroll with the rows, before the first message (only once the oldest page is loaded) and after the last row; `transcript.left` and `transcript.right` are narrow lanes beside the rows that show a dot at rest, open on hover or keyboard focus, and are hidden when the session view is too narrow. The turn marks (`TurnMarks`) and the session's buttons (`SessionActions`) are the built-in `transcript-lane` plugin's contributions to `transcript.right`. `sidebar.panel` is a tab of the sidebar: an icon in the project row, `icon` or `puzzle-piece`, with `title` and the key of `command` in its tooltip, and `badge` on its corner. `session.header` is a flex row one line high that gets only the width the title leaves, down to none, so keep contents to one line and let them truncate; a failing contribution renders nothing there.
- `ctx.commands.register(id, { title, run?, hideInPalette?, choices? })`: the command palette (⇧⌘P) lists it under the plugin's name while it has a handler, unless `hideInPalette` is true. Without `run`, a component runs it with `useCommandHandler`. `choices` returns `{ placeholder, items: [{ id, label, detail?, current? }], pick(id) }`, or null to leave it out of the palette, which then lists the items in place of running it.
- `ctx.transcript.addFilter(item => "show" | "hide" | "fold")`: decides how the transcript draws each item, and returns a function that removes the filter. It must be pure and synchronous, since it runs on every item each time the list changes. A hidden item is not drawn; a folded one shows as a one-line row the user opens. With several filters, `hide` wins over `fold`, and `fold` over `show`. A filter that throws is turned off and its error goes to `ivin plugin logs <id>`.
- `ctx.agentTools.describe(name, { icon, label(input, succeeded), summary: { running, done } })`: the words the transcript shows for calls to an agent tool of the plugin's server half, `name` being the one given to `ctx.methods.register`. `label` returns the row's text: "Read the page" when `succeeded`, else "Reading the page", which shows while the call runs and before the word "failed". `summary` is the step's phrase, said once for all the calls that share it ("used the browser"). Without it, the row shows the tool's MCP name.
- `ctx.keybindings.add({ key, command, when? })`, `ctx.notify({ kind?, message, action? })`, `ctx.fileIcons.add(row => node | null)`, `ctx.editorExtensions.add(extension)` (build it from `@ivin/plugin-api/editor`), `ctx.fileUrl(path)` for an `<img>` of a file of the plugin's folder.
- Hooks, imported from `@ivin/plugin-api/ui` and called in components: `useSession`, `useSessions`, `useProjects`, `useTabs`, `useAnnotations`, `useUsage`, `useDraft`, `useSendMessage`, `useOpenFile`, `useOpenView`, `useCallMethod` (calls a plugin's method) and the others its types list. Read the declarations rather than guessing a name: they are in the folder the plugin's `tsconfig.json` maps `@ivin/plugin-api/*` to, where `ui.ts` lists what a UI half imports, `host-context.ts` says what each hook does, `components/` holds the components and `types.ts` `Session` and the other shapes.
- Components such as `Button` and `Slot` also come from `@ivin/plugin-api/ui`; `HostComponents` in `components/host-components.ts` lists them all.

A throw while rendering is contained to the plugin's slot; an error in an event handler goes to `ivin plugin logs <id>`.

## Slots of your own

A plugin can offer places where other plugins add to it. List them in the manifest, each named after the plugin's id and a dot, and type their props by augmenting `SlotProps`:

```json
"ivin": { "id": "my-plugin", "ui": "src/ui.tsx", "slots": ["my-plugin.row-end"] }
```

```ts
declare module "@ivin/plugin-api/ui" {
  interface SlotProps { "my-plugin.row-end": { readonly sessionId: string } }
}
```

Draw it with `<Slot slot="my-plugin.row-end" props={{ sessionId }} />`. Another plugin adds to it with `ctx.slots.add("my-plugin.row-end", Component)`, after the same `declare module`. While the declaring plugin is missing, off or failed, those contributions show nothing and log nothing; a contribution to a slot that no active plugin declares is written once to `ivin plugin logs`. `useContributions(slot)` lists what a slot shows, after `order` and `replaces` (`{ id, pluginId, title, icon, badge, command }`), and `<Slot slot={...} props={...} only={id} />` draws one of them, as the sidebar draws the shown panel. `ivin plugin check` refuses a slot name without the id prefix. Your slot names and their props are what other plugins rely on: rename them as you would a public API.

## Replacing the sidebar or the tab bar

The window keeps the sidebar's card (width, resize handle, hide button, top row) and the tab bar's row, and draws inside them the first contribution of `sidebar.body` and of `tabBar.body`, the built-in `default-sidebar` and `default-tab-bar` plugins' unless one replaces them: `ctx.slots.add("sidebar.body", MySidebar, { replaces: "default-sidebar/sidebar.body" })`. When the replacement throws, the built-in one shows in its place. Read `plugins/default-sidebar` and `plugins/default-tab-bar` in ivin's repository for a full example. The tab model and the sidebar's commands stay in the app: `useSidebarPanel()` gives the shown `sidebar.panel` (`shown`, `show(id)`) and the focus requests the sidebar's keys make (`focusRequested`, `takeFocusRequest()`); `useTabs`, `useMoveTab`, `useCloseTab`, `useSelectPageTab` and the `Tab` and `TabList` components cover the tab bar, and `useTabGroups`, `tabSegments`, `useTabsReorder`, `useTabGroupMenu` and the `TabGroup` component its tab groups; `useTabSelection` the tabs selected together with Shift or ⌘ + click (`Tab` handles its own clicks); `ProjectSelect`, `ProjectStrip`, `ProjectRail`, `ProjectActionsMenu`, `ProjectIconPicker`, `ArchivedSessions`, `UpdateButton`, `SettingsButton` and `HistoryButtons`, with `useSelectProject`, `useOpenFolder`, `useCloseProject`, `useSetProjectIcon`, `useWaitingCounts`, `useShowArchivedSessions`, `useArchivedSessionsShown` and `useAvailableUpdate`, cover the sidebar.

## A stylesheet

For a layout the components do not draw, use `Split` (two panes, resized with the pointer or the arrow keys), `ResizeHandle`, `Collapsible`, and one stylesheet the manifest names: `"style": "src/style.css"`. Its rules apply only to the plugin's own elements: the window wraps each of its contributions and views in an element with `data-plugin="<id>"` and `display: contents`, and loads the file inside `@scope`, which stops at any other plugin's contribution drawn inside yours. Selectors need no prefix; to follow the window's layout, write `[data-window-layout="panels"] :scope .row`. `ivin plugin check` refuses colours, fonts and shadows written as raw values (use `var(--iv-…)`), `@import` and `url()`; lengths and layout are free. A saved change reloads with the plugin. A `Dialog`, `Menu`, `Select` or `Tooltip` draws its content outside your element, where the stylesheet does not reach, and a `@keyframes` name applies to the whole window, so start it with your id.

## Looking like ivin

By default, a plugin looks like the rest of ivin. This is a recommendation: when the user asks for a look of their own, follow the user.

- Build the UI from the components of `@ivin/plugin-api/ui`, and lay it out with `Stack` and `Block`. They already carry ivin's colours, spacing and type, and they follow the user's theme.
- Pick the component by what the user sees: a list of items to open or act on is `ListRow` in a `ListSection`; a short status is `Pill`; a pull request's or issue's state is `StatusTile`; steps in order are `Steps`; a choice is `ChoiceList` or `OptionList`; an empty list is `EmptyMessage`; a failure is `ErrorMessage`; secondary detail is a `Disclosure`; code or output is `CodeBlock`.
- Colour means something in ivin: green marks focus, selection and the primary action; amber marks only what waits on the user, except a question of the agent, which is blue (`waitingTone` picks between the two for waiting sessions); red marks only what failed. Give status a colour through `StatusMark` or `Pill`, and keep everything else in the neutral tones.
- A style the components do not cover uses the `--iv-` CSS variables (`var(--iv-text-muted)`, `var(--iv-space-2)`), so it still follows the theme.

## Views

A view is a screen the plugin declares in `package.json` and registers in `activate`:

```json
"views": { "board": { "title": "Board", "icon": "layout", "placements": ["subView", "sheet"], "defaultPlacement": "subView" } }
```

`ctx.views.register("board", { component })` provides its component; `ctx.views.open(sessionId, "<id>/board", params)` opens it. The user picks the placement with the setting `<id>.board.placement`.

A session's view can open in four placements: `subView` (a tab beside the chat), `side` (a column at the right of the window), `sheet` (docked on the composer) and `dialog`. Pick `side` for a view that follows the session, such as cards the agent sends or the files it touched: it stays visible while the user opens files, where a sub-view shows one at a time. The column stacks its views, each under a heading that folds it, and is about 300px wide, so lay the view out for a narrow width. A folded view, or one in a hidden column, stays mounted.

A view that belongs to no session, such as notes, declares `page` (a tab of the project's tab bar that fills the main area), `window` (over the whole window, like the settings page), or both, and nothing else: mixing them with `subView`, `side`, `sheet` or `dialog` makes the manifest invalid. Its component gets `OutsideSessionViewProps` (`params`, `placement`, `close`, no `sessionId`), and the plugin opens it from its own command or UI, since the app adds no button for it:

```json
"views": { "notes": { "title": "Notes", "icon": "file", "placements": ["page", "window"], "defaultPlacement": "page" } }
```

```tsx
import { defineUi, WindowViewLayout, type OutsideSessionViewProps } from "@ivin/plugin-api/ui";

function Notes({ params, placement }: OutsideSessionViewProps) {
  const body = <p>Note {String(params["id"])}</p>;
  // In the whole window, a resizable left column beside the main area; its width is kept per view.
  return placement === "window" ? (
    <WindowViewLayout sidebar={<NoteList />} sidebarLabel="Notes">
      {body}
    </WindowViewLayout>
  ) : (
    body
  );
}

export const activate = defineUi((ctx) => {
  ctx.views.register("notes", { component: Notes, title: ({ id }) => `Note ${String(id)}` });
  ctx.commands.register("open", {
    title: "Open notes",
    run: () => void ctx.views.openOutsideSession("<id>/notes", { id: 1 }, { placement: "page" }),
  });
});
```

`ctx.views.open` refuses such a view, and `ctx.views.openOutsideSession` a session's view, with a message that names the other. A `page` tab is stored with the project's tabs and comes back after a relaunch unless the view declares `restore: false`; a `window` view never does. The user moves a view between the two from its "Move to" menu.

## The server half

```ts
import { defineServer } from "@ivin/plugin-api/server";

export const activate = defineServer((ctx) => {
  console.log("started");
  ctx.signal.addEventListener("abort", () => console.log("stopped"));
});
```

It runs in the plugin host, a process of its own: a plugin that loops, crashes or passes 512 MB of heap takes its worker down, not ivin, and ivin restarts the worker without it (`ivin plugin list` shows it as `disabled`). `console` output and errors go to `ivin plugin logs <id>`. `ctx.signal` aborts when the plugin is deactivated, which a reload does before the new version's `activate` runs: anything started outside `ctx` (a timer, a socket) keeps running until you stop it on `abort`. Read the declarations in `@ivin/plugin-api/server` for the rest of `ctx`.

### Methods

A method is a function the server half offers to the UI half, other plugins, mini-apps, `ivin run` and the agent:

```ts
ctx.methods.register(
  "status",
  {
    description: "Returns { state }.",
    args: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  async (args, { caller }) => ({ state: "ready" }),
);
```

- ivin registers it as `<id>.status`, the id every caller gives, your own plugin included. A name with a dot is refused.
- `args` is the JSON Schema (draft 2020-12) of the arguments. ivin checks them before each call, so the handler does not. Without `args`, the handler gets any JSON; a call with no arguments gives null, or `{}` when the schema's `type` is `object`.
- `caller` says who called: `{ kind: "plugin", id }`, `{ kind: "miniApp", id }`, `{ kind: "window" }`, `{ kind: "cli", sessionId }` (null outside a session) or `{ kind: "agent", sessionId }`.
- `ivin plugin methods` lists every method with its description and schema. Read that list before writing what a built-in plugin already does.

The server half calls a method with `await ctx.methods.call("github.reference", { sessionId, number })`, which rejects with a `MethodError` (`code`, `message`, `details`). A component calls it with `const call = useCallMethod()`, whose promise gives `{ value }` or `{ failure, code, details }`, where `failure` is a text to show. The codes are `not_found` (the plugin is missing, off or failed: handle it, since plugins declare no dependency on each other), `invalid_args`, `not_permitted`, `timed_out`, `failed`, or one of the method's own: throw `new MethodError("rate_limited", "Wait 30 s.", { seconds: 30 })`, imported from `@ivin/plugin-api/server`. A handler that throws anything else, or one of ivin's codes, fails with `failed`.

`PluginMethods` types the arguments and the result of the built-in plugins' methods, so `ivin plugin check` reports a wrong argument. Type your own by augmenting it, and name the method to type its handler; ivin does not check the result:

```ts
declare module "@ivin/plugin-api/server" {
  interface PluginMethods {
    "my-plugin.status": { readonly args: { readonly id: string }; readonly result: { readonly state: string } };
  }
}
ctx.methods.register<"my-plugin.status">("status", options, ({ id }) => ({ state: id }));
```

To read GitHub, call `github.query` with `{ projectPath, query, variables? }`: it runs a GraphQL query as the project's account and returns its data. It is protected, so list it (see "Permissions"), and call it from the server half. It fails with `rate_limited` and `details.until` (epoch milliseconds) while the account has no points left, with `graphql_errors`, or with `failed` and a message to show. It refuses mutations: to write to GitHub, run `gh` as the project's account under `exec`. `github.projectAccount` with `{ projectPath }` returns the login, `gh auth token --user <login>` its token, and `GH_TOKEN` in `ctx.exec`'s `env` makes `gh` use it.

To let only the plugins and mini-apps that say so call a method, protect it: name it in the manifest, without your id, and say what it does. The user reads that text when asked to trust a caller:

```json
"ivin": { "id": "my-plugin", "server": "src/server.ts", "protectedMethods": { "query": "Read the team's tracker" } }
```

A caller lists it as `"permissions": { "methods": ["my-plugin.query"] }`. ivin refuses any other with `not_permitted`, and always the window (a UI half's `useCallMethod` too), `ivin run` and the agent, so a protected method is never an agent tool. Your own server half can call it. To test it, call it from a method of your own.

To give the agent a tool, add `agentTool: true`, which needs `args`: ivin serves the method to every session's agent through its MCP server, `ivin mcp`, without asking the agent's approval. The handler's `signal` aborts when the agent cancels the call or its `ivin mcp` closes: stop what the handler started on `abort`, since its result reaches no one. A string result reaches the model as text, `{ content: [{ type: "text", text }, { type: "image", data, mimeType }] }` as these parts (`data` in base64), and anything else as JSON. A tool started when no tool existed reaches only the sessions whose agent starts after it.

To tell agents when to use the plugin's tools, and which one to start with, set `ivin.agentInstructions` in the manifest, a text of 500 characters at most (a longer one, or one with an invisible character such as a zero-width space or an emoji's variation selector, makes the manifest invalid):

```json
"ivin": { "id": "my-plugin", "server": "src/server.ts", "agentInstructions": "Look a word up with my-plugin_lookup before you define it." }
```

`ivin mcp` sends it under the plugin's name when an agent starts, as long as the plugin is on in the session's project and offers an agent tool, so a change reaches only the agents started after it. All the plugins' instructions and ivin's own share 4,000 characters: one that does not fit is left out whole, and ivin's log names the plugin. Antigravity passes no instructions to its model, so put what an agent cannot do without in the tools' descriptions.

```ts
ctx.methods.register(
  "lookup",
  {
    description: "Looks a word up.",
    args: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    agentTool: true,
  },
  async (args, { caller }) => {
    if (caller.kind !== "agent") return "Only an agent can ask.";
    const { query } = args as { query: string };
    const choice = await ctx.approvals.request(caller.sessionId, {
      title: `Look up ${query}?`,
      choices: [
        { id: "once", label: "Allow" },
        { id: "deny", label: "Deny", deny: true },
      ],
    });
    return choice === "once" ? `Results for ${query}` : "The user denied it.";
  },
);
```

`ctx.approvals.request(sessionId, { title, detail?, choices })` asks the user in the session's transcript while its agent's turn or a background task runs, and resolves with the `id` of the choice picked; Escape picks the one marked `deny`, and Allow in the Working list the first one not marked `deny`, so put the narrowest first. It resolves with null when neither runs, when the turn ends before the user answers, or, asked from an agent tool's handler, when the agent cancels that call: the transcript then shows it as not answered.

A session's `projectPath` is the project's folder, or the path of its `.code-workspace` file for a workspace project; `workingFolder` is where its agent works.

`ctx.events.on(name, handler)` listens to what happens in ivin and returns a function that stops the handler, which receives one object:

| Event | Object |
|---|---|
| `session.created`, `session.started` (its first message is stored), `session.archived`, `session.restored` | `{ session }` |
| `session.changed` (each change of a session that exists; `previous` is the state given before) | `{ session, previous }` |
| `session.deleted` | `{ sessionId }` |
| `tab.opened`, `tab.closed` | `{ tab }` |
| `transcript.event` | `{ session, event }` |
| `annotation.changed` (added, or its data changed) | `{ annotation, previous }`, `previous` null for a new one |
| `annotation.removed` | `{ annotation }`, as it was |
| `setting.changed` (one of the plugin's own settings) | `{ key, value }` |

```ts
ctx.events.on("session.deleted", ({ sessionId }) => forget(sessionId));
const stop = ctx.events.on("transcript.event", { type: "tool_call" }, ({ session, event }) => {});
ctx.events.on("annotation.changed", { kind: "pr" }, ({ annotation, previous }) => {
  if (annotation.data.checks === "failing" && previous?.data.checks !== "failing") warn(annotation);
});
```

The `annotation.` events cover the annotations of every plugin, mini-app and the CLI, on sessions and projects: `annotation.ns` says who wrote it. They take the filter `{ kind }`, which types the data of a `pr`, an `issue` and a `citation`. A pull request linked to three sessions sends one event per annotation, so at least three: group them by `annotation.data.url`. Writing a `pr`, `issue` or `citation` again with the same data sends nothing; any other kind has no key, so each write adds an annotation and sends an event, and a handler that writes the kind it listens to would loop. Deleting a session sends `annotation.removed` for each annotation it had.

`transcript.event` takes the filter `{ type }`: use it rather than testing `event.type`, since ivin then sends the plugin no other. An unknown name is a type error, and an error in `ivin plugin logs <id>`. An event can be missed, while the plugin is off or when too many wait: a plugin that needs the exact state reads it when it starts (`ctx.sessions.list()`, `ctx.settings.get(key)`), after it called `ctx.events.on`. To keep data per session, clean it up in `session.deleted`; `ctx.sessions.get` finding no session does not mean it was deleted, since it leaves out archived ones too. To run something beside a session's tab, start and stop it in `tab.opened` and `tab.closed`: they come once per tab however it opens or closes, and a tab is `{ projectPath, sessionId }` for a session's or `{ projectPath, view, params }` for a page's.

To read what a session already holds, `ctx.transcript.listEvents(sessionId, { type?, after?, limit? })` resolves with `{ events, next }`: a page of its past events in order, shortened as those of `transcript.event` (`getEvent` gives the whole one). Pass `next` as `after` for the next page, until it is null; a page holds at most 100 events, and fewer when they are large. A `tool_call` event has the `kind` of its tool (`command`, `read`, `edit`, `search`, `skill`, `agent`, `todo`, `other`), so test it rather than tool names, which differ per harness. To read the past then follow new events without missing or repeating one, listen first, read every page, and skip the ids already seen:

```ts
import type { TranscriptEvent } from "@ivin/plugin-api/server";

const seen = new Set<string>();
const take = (event: TranscriptEvent) => {
  if (seen.has(event.id)) return;
  seen.add(event.id);
  if (event.kind === "edit") show(event);
};
ctx.events.on("transcript.event", { type: "tool_call" }, ({ event }) => {
  if (event.sessionId === sessionId) take(event);
});
let after = null;
do {
  const page = await ctx.transcript.listEvents(sessionId, { type: "tool_call", after });
  page.events.forEach(take);
  after = page.next;
} while (after !== null);
```

A new event can come before an older one of a page: sort by `event.sequence` when the order matters. Do not keep `after` across restarts, and tell events apart by `id`, never by `sequence`: a turn the user interrupts early leaves the transcript, and its sequences are used again.

`listEvents` rejects for a session that does not exist, and reads an archived one.

`ctx.sessions.send(sessionId, text)` sends a message to a session as the composer does, so it waits behind a running turn, and `ctx.sessions.create({ projectPath, text?, workingFolder? })` creates a session of an open project, opens its tab at the end of the project's bar without selecting it, and resolves once the session exists, before its worktree is ready; `text` is its first message. Both resolve with the session.

Keep small values in `ctx.storage` (`get`, `set`: JSON, kept per plugin). Keep anything bigger, such as Markdown files or your own SQLite database, in `ctx.dataDir`: the absolute path of a folder that is yours, `<ivin home>/data/<id>/`. It exists before `activate` runs, only the user can read it, it survives a reload, an update and a relaunch, and ivin deletes it when the user removes the plugin, except an external plugin's, which `ivin plugin uninstall` keeps. Open a database with `node:sqlite` under it. A synchronous query runs on the plugin host's worker, and one that holds it past 5 seconds gets the plugin disabled for blocking, so keep queries short.

## Permissions

Permissions limit `ctx` only: a server half is Node code and can bypass them. Always go through `ctx`, so that the user sees what the plugin uses.

`ctx.exec`, `ctx.harness.beforeSpawn`, `ctx.sessions.send` and `ctx.sessions.create` in the server half, `ctx.methods.call` of a protected method in the server half, and `ctx.fetch` in either half, fail unless `ivin.permissions` declares the call, with the missing permission in `ivin plugin logs <id>`:

```json
"permissions": { "harness": ["beforeSpawn"], "exec": ["gh", "git"], "fetch": ["api.github.com", "*.example.com"], "sessions": ["send", "create"], "methods": ["github.query"] }
```

`ctx.exec(program, args, { cwd?, env?, timeout?, input? })` writes `input` to the program's standard input. `exec` names a program as passed to `ctx.exec` (a path matches only itself), `fetch` a host, both take `"*"` for any. `sessions` lists `send` and `create`, which reach the sessions of every project, a project plugin's too. `methods` lists the protected methods of other plugins, by full id (`ivin plugin methods` marks them `protected`); any other method needs no permission. The UI half reaches no other origin with the window's own `fetch`: use `ctx.fetch`. The user sees them as written in the manifest, in Settings > Installed for every plugin and when asked to trust a project or external plugin, who is asked again when they change.

## When something fails

- Nothing changed on screen: `ivin plugin list` (is the half `failed`?), then `ivin plugin logs <id>`.
- `ivin plugin check <id>` says the plugin has no `tsconfig.json`: copy the one of a plugin made by `ivin plugin new`.
- `ivin doctor` checks ivin itself, including that this skill is installed.

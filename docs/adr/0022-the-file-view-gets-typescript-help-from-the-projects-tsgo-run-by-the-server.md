# The file view gets TypeScript help from the project's tsgo, run by the server

The file view gets its TypeScript and JavaScript help (errors, hover, go to definition, completion) from `tsgo --lsp --stdio`, the language server of TypeScript 7. The server starts the process and relays its JSON-RPC messages to the window, unchanged, through an RPC subscription: the same pattern as the terminal ([ADR-0021](0021-the-terminal-emulator-is-xterm-js-and-its-shell-runs-in-the-server-through-node-pty.md)). In the window, `@codemirror/lsp-client` speaks the protocol. The app's own code view (`core/components/code-view`) uses it, not a plugin. Its built-in hover, signature help, navigation, rename and formatting are used as they are. Code is written only for what it lacks: one file open in several editors, `completionItem/resolve` (tsgo sends an auto-import's edits only there), code actions, Mod-click, and pulled diagnostics if tsgo does not publish them.

ivin uses the tsgo that the project has installed: TypeScript 7's platform package or `@typescript/native-preview`. It looks in `node_modules` from the file's folder up to the root of the file's repository (the root of the worktree, not the checkout's). A repository with none installed (a fresh worktree before `pnpm install`) gets the tsgo that ships with ivin, TypeScript 7's platform package for the build's own platform, whatever TypeScript the project declares. The file view then says that none was found in the project and which version runs, so a project on TypeScript 5 is warned that some errors may be wrong. The `tsgo` on the user's `PATH` is not used. tsgo is code from the project or from ivin, but it runs only in a trusted project ([ADR-0010](0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)).

The transport carries any language server. Only how the server is found is TypeScript's.

## Considered options

- **A built-in plugin**, as ADR-0009 places a feature. Rejected for now. The plugin API has no long-lived process with stdio (`ctx.exec` waits for the end and kills after 30 s). It has no channel between a plugin's UI half and its server half. And `@ivin/plugin-api/editor` shares only `@codemirror/state` and `@codemirror/view`, so a plugin's `lsp-client` would bring its own copy of `language`, `autocomplete` and `lint`, which the host editor would not recognise. The file view's editor is already a host component (`FileView`).
- **No help when the project has no tsgo installed**: the first version of this decision. Rejected later: a worktree without `pnpm install` had no help at all, and the false errors TypeScript 7 reports on a TypeScript 5 project (for the options it removed: `baseUrl`, `moduleResolution: node`, `target: es5`…) are better shown with a notice than hidden by no help.
- **The `tsgo` on `PATH`**: rejected. Its version is the user's accident, and it is a second place to look.
- **tsrs, Cloudflare's Rust port of tsgo**: put off. It is experimental, and its language server has documented gaps. Look again at its stable release.
- **The project's `tsserver` through `typescript-language-server`, for projects on TypeScript 5**: put off. It is a second server to find, run and test. Add it when a project needs it.
- **TypeScript in a web worker** (`@valtown/codemirror-ts`): rejected. The worker would need every file and every type in `node_modules`, which does not hold on a real repository.
- **The MonoCode fork's own hover, signature help and go to definition**: not ported. They were written before the fork adopted `lsp-client`, which now has them.

## Consequences

- ivin ships about 26 MB of TypeScript 7 per platform.
- An editable file view of a TS/JS file starts or joins a tsgo process. A diff, or a file read-only outside the working folder ([ADR-0015](0015-the-file-view-reads-a-file-outside-the-working-folder-read-only-when-the-user-opens-it.md)), does not.
- A working folder of several repositories gets one tsgo per repository. Go to definition does not cross from one repository to another.
- Each worktree has its own tsgo, never shared, so sessions in several worktrees of one project each load the whole project. At most 3 run across the app, and each stops 2 minutes after none of its files is on screen.

**Revisit if** the plugin API gains long-lived processes and a channel between a plugin's halves, or projects without TypeScript 7 need the help too.

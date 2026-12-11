# The file view gets TypeScript help from the project's tsgo, run by the server

The file view gets its TypeScript and JavaScript help (errors, hover, go to definition, completion) from `tsgo --lsp`, TypeScript 7's language server. The server runs it and relays its messages to the window unchanged, as it does for the terminal ([ADR-0021](0021-the-terminal-emulator-is-xterm-js-and-its-shell-runs-in-the-server-through-node-pty.md)), and `@codemirror/lsp-client` speaks the protocol in the window. The transport carries any language server; only how the server is found is TypeScript's.

ivin uses the tsgo the project has installed, found from the file's folder up to its repository's root. A repository with none (a fresh worktree before `pnpm install`) gets the tsgo that ships with ivin, and the file view says which version runs. The `tsgo` on the user's `PATH` is never used. tsgo runs only in a trusted project ([ADR-0010](0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)).

## Considered options

- **The MonoCode fork's own hover, signature help and go to definition**: not ported, since `lsp-client` now has them; its built-in features are used as they are.
- **A built-in plugin**: rejected for now. The plugin API has no long-lived process with stdio, no channel between a plugin's two halves, and shares too little of CodeMirror for a plugin's `lsp-client` to work with the host editor.
- **No help when the project has no tsgo**: the first version of this decision, rejected later because a worktree without `pnpm install` had no help at all, and TypeScript 7's false errors on a TypeScript 5 project are better shown with a notice than hidden.
- **The `tsgo` on `PATH`**: rejected because its version is the user's accident, and it is a second place to look.
- **tsrs, Cloudflare's Rust port**: put off until its stable release.
- **The project's `tsserver`, for TypeScript 5 projects**: put off until a project needs it.
- **TypeScript in a web worker**: rejected because the worker would need every file and every type in `node_modules`.

## Consequences

- ivin ships about 26 MB of TypeScript 7 per platform.
- Each worktree has its own tsgo, never shared, so sessions in several worktrees of one project each load the whole project.

## Revisit if

The plugin API gains long-lived processes and a channel between a plugin's halves, or projects without TypeScript 7 need the help too.

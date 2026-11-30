# The terminal emulator is xterm.js, and its shell runs in the server through node-pty

The terminal view draws its screen with xterm.js 6. It uses the WebGL renderer, and the fit, search, web-links and unicode-graphemes addons. The shell runs in the server through `node-pty`, and only bytes cross the RPC: `terminal.write` sends the input, and `terminal.output` streams the output. The emulator sits behind a small interface in `packages/ui`, with one adapter, the only file that imports xterm.js. Replacing the emulator changes that adapter and nothing else.

`node-pty` is the app's one native module. Version 1.x uses N-API, so the same binary loads in Node and in Electron, and Electron needs no rebuild. The server bundle leaves it out, ships it beside `main.js`, and the packaged app unpacks it from the asar archive.

## Considered options

- **ghostty-web** (`libghostty-vt` compiled to WASM, with the xterm.js API): rejected for now, although its screen is closer to a native terminal. As of November 2026, its last release is v0.4.0 from December 2025. Alt with a printable key sends no ESC prefix (#203), which breaks readline, emacs and tmux bindings. IME input fails for Korean and puts CJK text in the wrong place (#119, #97). Its WASM memory gets corrupted after freeing a terminal that drew grapheme clusters (#141, #210), and a session opens and closes several terminals. It has no WebGL renderer (#155) and no search or serialize. Its key handler inverts xterm.js's contract (#192).
- **The full libghostty with its native renderer**: rejected, because a Metal surface does not compose inside a Chromium window.
- **The PTY in the Electron main process**: rejected, because the server already owns processes, projects and worktrees, and closes a terminal with its project or its session.

## Consequences

- A packaged-app test checks that the native module loads, since only the asar archive breaks it.
- The darwin prebuild of `node-pty` ships `spawn-helper` without its execute bit. The server sets the bit before the first spawn, and the build sets it on the copy it ships.

**Revisit if** ghostty-web publishes a release on `libghostty-vt` 1.0 that has search and serialize, and fixes Alt and IME input.

# The terminal emulator is xterm.js, and its shell runs in the server through node-pty

The terminal view draws its screen with xterm.js, behind one adapter in the UI package, so replacing the emulator changes that file only. The shell runs in the server through `node-pty`, and only bytes cross the RPC. `node-pty` is the app's one native module; its N-API binary loads in Node and in Electron with no rebuild.

## Considered options

- **ghostty-web** (`libghostty-vt` compiled to WASM, with the xterm.js API): rejected for now, although its screen is closer to a native terminal. As of November 2026 its last release is from December 2025; Alt sends no ESC prefix, which breaks readline, emacs and tmux bindings (#203); IME input fails for Korean and misplaces CJK text (#119, #97); its memory gets corrupted after freeing a terminal (#141, #210); it has no WebGL renderer, search or serialize; and its key handler inverts xterm.js's contract (#192).
- **The full libghostty with its native renderer**: rejected because a Metal surface does not compose inside a Chromium window.
- **The PTY in Electron's main process**: rejected because the server already owns processes, projects and worktrees, and closes a terminal with its project or its session.

## Revisit if

ghostty-web publishes a release on `libghostty-vt` 1.0 that has search and serialize, and fixes Alt and IME input.

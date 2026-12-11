# Keyboard shortcuts are keybindings that map a key to a command, in a file the user edits

Every action a shortcut can trigger is a command, with an id. A keybinding maps a key to a command id, optionally in a named area of the window; with no area it applies everywhere, and when several apply, the area closest to the focus wins. The core and the plugins declare defaults, and `~/.ivin/keybindings.json` changes them:

```json
[
  { "key": "mod+\\", "command": "sidebar.toggle" },
  { "key": "enter", "command": "-composer.send", "when": "composer" },
  { "key": "mod+enter", "command": "composer.send", "when": "composer" }
]
```

A `-` before the command id removes that default keybinding. When two keybindings take the same key in the same area, the user's wins.

A key that acts on the app is a command; a key that moves inside one control (arrows in a menu, Shift+Enter for a new line) stays in that control and cannot be rebound. The file tree and the editable code view are exceptions: users bring their editor's keys to them, so the tree's moves and the code view's editing actions (comment, move a line, find…) are commands too; typing a name in the tree, typing, the cursor's moves, undo and redo in the code view stay in them.

## Considered options

- **A shortcut holding its own code**: rejected because the command palette, the CLI and other plugins need to run the same action without a key.
- **Conditions over the app's state, as in VS Code** (`composerFocus && !menuOpen`): not built yet. An area name is a valid condition, so `when` can accept conditions later without breaking existing files.

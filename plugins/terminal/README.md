# terminal

A shell in the session's working folder, as the view `terminal/shell` (`{ terminalId }`, placements `subView` and `dialog`, default `subView`, `restore: false`). Each terminal is its own sub-view; the server keeps it running when the view is not on screen, and the screen is drawn again from the server's snapshot when the view mounts.

The view is the host's `TerminalScreen`: the emulator, the find panel (⌘F through the command `terminal.find`, bound in the `terminal` area), and the row that starts a new shell once the shell exited or failed to start. The plugin supplies the data and acts through `useLive` on its view, which the host calls for every open view:

- the tab's title is the terminal's own (`useTerminal`): the user's name, else the foreground process;
- Rename (the tab's menu, or a double click on its title) calls `useRenameTerminal`; an empty name gives the process name back;
- closing the view calls `useCloseTerminal`, after asking in the host's dialog when the terminal is `busy`. The same question comes before a move of the session to another working folder, which closes its views.

The command `terminal.new` (``ctrl+` ``) opens a terminal for the session on screen with `useOpenTerminal` and then its view with `useOpenView`. A failure to open (the working folder deleted, the project not trusted) is a notification with the host's wording. Two more ways to the same command: the "Terminal" entry of the "+" menu in the sub-view row (`ctx.views.addLauncher`, with the key as its hint), and the launcher's button at the top of the transcript's right column. A terminal view whose terminal no longer exists shows "This terminal was closed." and a Close button. The command's handler is the `window.overlay` contribution `terminal/commands`, which knows the session on screen.

The terminal keeps every key for the shell, Esc and Ctrl chords included, except the ⌘ or Ctrl chords a window keybinding takes (⌘W, ⌘F). Find also answers to ⌃⇧F, since a plain Ctrl+letter goes to the shell.

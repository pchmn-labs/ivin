# Go to session and the command palette are one palette, centred over a dimmed window

Go to session (⌘K) and the command palette (⇧⌘P) open the same palette, which searches the sessions of every open project and the commands that can run at that moment. Its filters show as chips at the start of the field: ⌘K opens it with Sessions and the selected project, ⇧⌘P on Commands, and Backspace in the empty field removes the last chip to widen the search one step at a time; `>` typed first sets Commands. Every quick pick, go to file included, sits centred in the window, about 620px wide, its top at about a sixth of the window's height, over the window dimmed with `--iv-backdrop` and a light blur. Sessions are grouped before commands in a typed search; picking a session of another project selects that project and opens the session's tab.

## Considered options

- **A preview pane beside the list**: rejected because it repeated what a row already shows and was empty for commands.
- **One flat list mixing sessions and commands by score**: rejected because hundreds of sessions bury the commands.
- **Two popups with their own placement**: rejected because both actions are the same jump to an item; keeping one `QuickPick` gives plugins the same placement.

## Consequences

- `QuickPick` stays the host component plugins use, and its props stay compatible; the placement and backdrop apply to every quick pick.
- The keybindings stay commands: `session.goTo` (⌘K) and `palette.open` (⇧⌘P) open the same palette with different scopes.

# The window's frame stays in the app, and what fills it comes from plugins

The UI package draws the window's frame: the sidebar, the tab bar, the session view that holds the transcript list, and the slots. What the user reads and works with inside it comes from plugin contributions, the built-in ones included, such as the session list and the composer, so a user plugin can replace any of them.

A built-in plugin imports only what a user's plugin can. What it cannot build from that is added to the plugin API: a hook for each act and each piece of data, and a host component for each part that holds the app's own machinery.

## Considered options

- **The transcript list as a plugin**: rejected because the way it draws rows and keeps the view in place is what keeps a long session smooth ([ADR-0026](0026-the-transcript-draws-every-loaded-row-and-the-browser-skips-those-away-from-the-view.md)), and its rows are already contributions.
- **The tab bar as a plugin**: rejected because it is layout; it takes decoration contributions instead.
- **The composer's parts as plugin code**: rejected for the field, the pickers and the run options menu, because they hold browser code (a contenteditable field, drag and drop, file reading) and state a plugin cannot reach. They are host components, so the composer plugin decides what the composer shows and does, and the host draws those parts.

## Consequences

- A plugin cannot carry CSS, so layouts a plugin needs, such as the composer's, come from host components.

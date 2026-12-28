# A plugin declares its views in its manifest, and the app picks where a view opens

A plugin decides what a **view** shows, and the app decides its **placement**, where it opens, so the user can move a view without a change to the plugin. A plugin declares each view in its manifest, with the placements it can open in and its default, and registers its component in code. The user's setting for the view wins over the caller's choice and the default. A view is identified by its name and its parameters, so opening an equal view selects the open one. The app's own views are plugins' views, so a user plugin replaces them like any contribution ([ADR-0009](0009-the-window-frame-stays-in-the-app-and-its-features-are-plugins.md)).

A view belongs either to a session (a sub-view, the side column, the sheet, a dialog) or to none (a `page` in the tab bar, or over the whole `window`), never to both: a move between the two sides would have to invent or drop a session.

The **side column** (`side`) holds what follows the session, such as the cards its agent sends: a sub-view would be hidden as soon as the user opens a file. It shows every view opened there, stacked, beside the chat and the open file.

## Why the manifest

All UI halves activate when the window starts, so registering in code alone would give the app the same information a moment later. The manifest keeps it available before a plugin activates, which loading UI halves on demand will need, and moving it there after the plugin API is frozen would break every plugin that has views.

## Considered options

- **The plugin picks the placement in code**: rejected because the user could not move a view without editing the plugin.
- **One placement table in the settings**: rejected for a setting per view, which shows on its plugin's settings page and accepts only that view's placements.
- **Free splits of the main area**, in place of the side column: rejected because one column of stacked views covers the need, with far less to place and to store.
- **A wider `transcript.right` slot, or a slot of its own**, in place of the side column: rejected because the user could not move the view, and `transcript.right` is hidden in a narrow chat.
- **A key given by the plugin to identify a view**: rejected because the parameters already say which file, task or terminal the view shows.

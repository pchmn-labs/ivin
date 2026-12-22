# default-sidebar

What the sidebar shows under its top row: a `sidebar.body` contribution (`default-sidebar/sidebar.body`), built only from `@ivin/plugin-api` so a user plugin can replace it with `replaces: "default-sidebar/sidebar.body"`. The window keeps the sidebar's card, its width and resize handle, the hide button and the top row; when a replacement fails, this contribution shows in its place.

It draws the project rail or the project strip (`settings.sidebar.layout`), each ending with the update and settings buttons; the project's column, whose head holds the project select, the `sidebar.panel` contributions as icon tabs (`useContributions`, the shown one through `useSidebarPanel` and `<Slot only>`) and the project's actions menu, or the archived sessions while they are shown (`useArchivedSessionsShown`); and the `sidebar.bottom` panel, resized from its top edge. When a key asks for the focus (`sidebar.focus`, a panel's keybinding), `src/hooks/use-panel-focus.ts` moves it to the selected session row, a tree, or the panel's first control, waiting up to 3 s for a panel still loading.

It declares one slot, `default-sidebar.panel-end`, under the shown panel in its scrolling area. Its layout is in `src/style.css`, which the window limits to its own elements.

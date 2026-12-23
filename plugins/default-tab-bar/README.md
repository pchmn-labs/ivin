# default-tab-bar

What the tab bar shows after the window's buttons: a `tabBar.body` contribution (`default-tab-bar/tabBar.body`), built only from `@ivin/plugin-api` so a user plugin can replace it with `replaces: "default-tab-bar/tabBar.body"`. The window keeps the bar itself, the tab model and its commands (open, close, select, reorder, ⌘W, `tab.moveLeft`/`tab.moveRight`, `tab.new`), the close prompt and the pages' lives; when a replacement fails, this contribution shows in its place.

It draws Back and Forward (`HistoryButtons`, which draws nothing where the sidebar's top row holds them), the selected project's tabs in order (`useTabs`, each a host `Tab` with its menu, card and close button), its tab groups around theirs (`useTabGroups`, `tabSegments`, each a host `TabGroup`), all of which drag to reorder (`useTabsReorder`), and the **+** that runs `tab.new`. It declares one slot, `default-tab-bar.end`, after the **+**. Its layout is in `src/style.css`.

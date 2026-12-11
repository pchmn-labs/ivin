# A web page is a view of the desktop app laid over the window, in one storage for every page

ivin shows web pages inside its window, in the `browser` plugin's view and in any plugin through the plugin API's `WebPage`. The page is an Electron `WebContentsView` that the desktop app lays over the window, at the box of the element `WebPage` renders.

- A page runs in Chromium's sandbox with no preload and no Node, so it can do what a link opened in a browser does and nothing more. That is why `WebPage` needs no permission in the manifest.
- Every page shares one persistent storage, apart from ivin's window and from the default browser, so the user signs in to a site once in ivin.
- The page is drawn above the whole window, so while one of the window's own menus or dialogs overlaps it, a capture of the page stands in for it.

## Considered options

- **The `<webview>` tag**: rejected because Electron discourages it, and it needs `webviewTag` on ivin's window, which any code in the window could then use.
- **A separate Electron window**: rejected because it takes the user out of ivin's window.
- **A storage per provider**: rejected because a page cannot change storage as it navigates from one site to another.
- **Hiding the page without a capture while an overlay is open**: rejected because the view under a menu would go blank each time a menu opens.

## Consequences

- A key pressed while the focus is in a page goes to the page, not to ivin's keybindings.
- An overlay drawn outside Base UI's portals, such as a popup a plugin positions itself, is not seen and draws under the page.

## Revisit if

Electron gives a view that draws inside the window's own layers, or the capture under an overlay shows too late to look like the page itself.

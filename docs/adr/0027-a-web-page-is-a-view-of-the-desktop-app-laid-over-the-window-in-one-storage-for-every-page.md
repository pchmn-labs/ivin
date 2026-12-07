# A web page is a view of the desktop app laid over the window, in one storage for every page

ivin shows web pages inside its window: the `browser` plugin's view `browser/page`, where web links open when the user's setting says so, and any plugin that draws a page. A plugin draws one with the plugin API's `WebPage` component, which takes the address and fills its parent, with the host's address bar over the page when given `bar`. The page is an Electron `WebContentsView` that main creates and lays over the window, at the box of the element `WebPage` renders: the window sends that box each frame it changes, and hides the page while the element has no box, is hidden or unmounts.

- `WebPage` needs no permission in the manifest. A page runs in Chromium's sandbox, with `contextIsolation`, no preload and no Node, so it can do what a link opened in a browser does, and nothing more: it cannot reach `window.ivin`, open a window of its own (a link it opens in a new tab loads in the same page), navigate ivin's window, or load the app's own page or a `file:` URL. A `mailto:` link goes to the system.
- Every page shares one storage, the Electron partition `persist:browser`: its cookies and site data stay across relaunches, apart from ivin's window and from the default browser. The user signs in to GitHub once in ivin. A provider's sign-in, when ivin connects to GitHub or Linear, happens in that storage too.
- The page is drawn above the whole window, so the window's own menus, popovers and dialogs would sit under it. While one of them shares an area with the page, `WebPage` draws a capture of the page (`capturePage`) in its place and hides the page, then shows it again when the overlay closes. Base UI puts a popup opened inside a dialog in the dialog's portal, so each portal counts on its own, except the one that holds the page itself.
- A page lives as long as its `WebPage`, or, given a `pageKey`, as long as something holds that key: a `WebPage` with it, or `useKeepWebPage(key)`, and 5 seconds after the last one lets go, so a view moving to another placement finds its page as it was. The `browser` plugin holds each open view's page from its `useLive`, so switching between the views of a tab keeps each page's history and scroll.

## Considered options

- **The `<webview>` tag**: rejected because Electron discourages it, and it needs `webviewTag` on ivin's window, which any code in the window could then use.
- **A separate Electron window**: rejected because it takes the user out of ivin's window, which is what the browser view is for.
- **A storage per provider**: rejected because a page cannot change storage as it navigates from one site to another.
- **A permission for `WebPage` in the manifest**: rejected because a page has no more power than a link, which any plugin can already draw.
- **Hiding the page without a capture while an overlay is open**: rejected because the view under a menu would go blank each time a menu opens.

## Consequences

- The window holds one `WebContentsView` per page that is open, not per tab, and main closes them all when the window reloads.
- A key the user presses while the focus is in a page goes to the page, not to ivin's keybindings.
- An overlay drawn outside Base UI's portals, such as a popup a plugin positions itself, is not seen and draws under the page.

## Revisit if

Electron gives a view that draws inside the window's own layers, or the capture under an overlay shows the page too late to look like the page itself.

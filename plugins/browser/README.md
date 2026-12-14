# browser

Web pages inside ivin, as the view `browser/page` (`{ url, pageId? }`, placements `subView` and `dialog`, default `subView`, restored after a relaunch). Its page is the host's `WebPage` with its `bar`, held under the key `browser:<session id>\n<url>`, followed by `\n<pageId>` when given (`rules/page-key.ts`): `usePageLive`, which the host calls for every open view, keeps that page with `useKeepWebPage`, so a view that is not on screen keeps its history and scroll, and gives the tab the page's title, else the site's host, and the window the address the page shows now (`ViewLive.url`).

The command `browser.newPage` opens a blank page: the view with `{ url: "", pageId }`, a random `pageId` that tells it from another blank page. It is the "Browser" launcher (`ctx.views.addLauncher`) of the sub-view row's "+" menu and of the transcript's right column, and its handler is the `window.overlay` contribution `browser/commands`, which knows the session on screen. The tab says "New page" until the page names itself.

Each page's last address and title are kept in `localStorage` (`hooks/use-page-record.ts`, the 200 most recent), so a view restored after a relaunch opens where it was, though its parameters still hold the address it opened with.

The manifest's setting `openLinksIn` (`ivin` or `Default browser`) is read by the window, which routes every web link clicked in it (`packages/ui/src/modules/web-page`): a link selects the session's page view that shows its address now, else opens a new view `{ url, pageId }`, so a view that went elsewhere since is never taken for the link.

Every page shares one storage partition: cookies and site data, so most sign-ins, carry across pages and reach no other part of ivin (`sessionStorage` stays with its page). With the manifest's setting `storagePerProject` on, a page passes its session's project to `WebPage` (`project`), and the desktop app gives each project a storage of its own; a page keeps the storage it was created in until it closes. A menu, popover or dialog that covers a page draws over a still image of it, and the live page returns when it closes.

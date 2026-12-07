# browser

Web pages inside ivin, as the view `browser/page` (`{ url }`, placements `subView` and `dialog`, default `subView`, restored after a relaunch). Its page is the host's `WebPage` with its `bar`, held under the key `browser:<session id>\n<url>` (`rules/page-key.ts`): `usePageLive`, which the host calls for every open view, keeps that page with `useKeepWebPage`, so a view that is not on screen keeps its history and scroll, and gives the tab the page's title, else the site's host.

Each page's last address and title are kept in `localStorage` (`hooks/use-page-record.ts`, the 200 most recent), so a view restored after a relaunch opens where it was, though its parameters still hold the address it opened with: opening that address again selects the view, wherever it went since.

The manifest's setting `openLinksIn` (`ivin` or `Default browser`) is read by the window, which routes every web link clicked in it (`packages/ui/src/modules/web-page`).

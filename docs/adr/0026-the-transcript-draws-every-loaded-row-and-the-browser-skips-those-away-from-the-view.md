# The transcript draws every loaded row, and the browser skips those away from the view

The transcript is a plain scrolling list of every loaded row, each with `content-visibility: auto`: the browser does not lay out or paint a row away from the view, and its own scroll anchoring keeps the view in place when a row above it changes height, in the same layout as the change. What anchoring cannot hold (a row reaching the view before it is drawn, a view scrolled to its very top, a row the user folds) is handled by code of ours.

On Virtuoso, scrolling up through a long session made the view jump: Virtuoso mounts only the rows near the view, gives the others a guessed height, and corrects `scrollTop` from script after the browser has already scrolled.

| Chromium's CPU slowed 8×, production React with the React Compiler | Virtuoso 4.18, one run | Every row, `content-visibility`, two runs |
|---|---|---|
| Scrolling 800 items from top to bottom | 25.0 fps | 34.5 and 33.7 fps |
| Scrolling 300 messages with the column of marks | 18.2 fps | 37.5 and 29.7 fps |
| Streaming a 2,000-token answer | 45.6 fps | 46.9 and 39.7 fps |
| Opening the 800 items | 1,195 ms | 651 and 790 ms |
| Jumping to the first of 300 messages, every page between loaded at once | 668 ms, longest frame 117 ms | 2,408 and 2,592 ms, longest frame 1,850 and 2,000 ms |

In the production app, a fast scroll from the end to the first message of a 1,006-item session dropped 37 and 31 of about 378 frames on Virtuoso, against 9 and 10 now.

The cost is the jump far back: every row between the oldest loaded one and the target mounts in one frame. A CPU profile had already shown that mounting a row (Markdown and layout) is the cost, not the list.

## What plugins change in the list

Plugins change which rows the list draws, not how it draws them. A plugin's filter (`ui.transcript.addFilter`) says for each item `show`, `hide` or `fold`; the list applies every active filter before it draws, so a hidden item is never mounted, and a folded one is the app's one-line row. A row keeps its key whatever the filters say, so a filter that comes or goes while a message streams does not mount the message again. When a filter changes, the view goes back to the first row in view that the filter keeps.

Plugins add around the rows through slots: `transcript.top` and `transcript.bottom` outside the scroll, `transcript.start` and `transcript.end` inside it, and the lanes `transcript.left` and `transcript.right` beside it. The column of marks stays one column measured against the rows, not a part of each row, so a lane adds nothing to the cost of mounting a row.

A row contribution that returns `null` to hide its row was rejected: the list would still mount and measure the row.

## Considered options

- **Keeping Virtuoso and guessing heights closer**: rejected because any guess leaves a correction from script for each row that differs, which is what the user saw. Virtuoso was kept once before over virtua, which measured slower (28.9 against 37.1 fps scrolling on CI) and needed the scroll behaviours written by hand.
- **virtua and TanStack Virtual**: rejected because they guess heights too, and keep the same correction.

## Revisit if

A jump or a page load freezes the window in a session users keep open: rows then mount in several frames, or rows far from the view leave the page again.

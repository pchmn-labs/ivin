# The transcript draws every loaded row, and the browser skips those away from the view

Supersedes [ADR-0006](0006-the-transcript-stays-on-virtuoso.md).

Scrolling up through a long session on Virtuoso made the view jump. Virtuoso mounts only the rows near the view and gives the others a guessed height; each row it mounts above the view has another height, and Virtuoso corrects `scrollTop` from script, after the browser has already scrolled. A fast scroll on a trackpad shows each correction.

Now the transcript is a plain scrolling list of every loaded row, and each row has `content-visibility: auto`: the browser does not lay out or paint a row away from the view, and counts it as one 40px line until it draws it once. The browser's own scroll anchoring then keeps the view in place when a row above it changes height, in the same layout as the change. Its limits are the code we keep:

- A row that reaches the view before it is drawn grows from its own top, which anchoring cannot hold, so a fast scroll ran through each page in one line per row and loaded page after page. The rows within two view heights of the visible part are therefore drawn ahead (`data-near`), and the last 20 rows are always drawn, so a session opens at its true end.
- Anchoring does not move a view scrolled to its very top, and a turn's row takes a new id once its first items load. The view keeps the first rows in view and puts them back where they were after older items load (`useReadingPlace`).
- A row whose turn the user folds or unfolds, or brought into view by a jump, is held where it is until the user scrolls, since the rows around it are drawn after it moves.
- Paint containment clips what overflows a row, such as the floating row of actions over the next message, so a hovered or focused row is drawn without it.
- A message's images load once they come into view, since every loaded row is now in the page.

`react-virtuoso` leaves the UI's dependencies.

| Chromium's CPU slowed 8×, production React with the React Compiler | Virtuoso 4.18, one run | Every row, `content-visibility`, two runs |
|---|---|---|
| Scrolling 800 items from top to bottom | 25.0 fps | 34.5 and 33.7 fps |
| Scrolling 300 messages with the column of marks | 18.2 fps | 37.5 and 29.7 fps |
| Streaming a 2,000-token answer | 45.6 fps | 46.9 and 39.7 fps |
| Opening the 800 items | 1,195 ms | 651 and 790 ms |
| Jumping to the first of 300 messages, every page between loaded at once | 668 ms, longest frame 117 ms | 2,408 and 2,592 ms, longest frame 1,850 and 2,000 ms |

In the app built for production, a session of 1,006 items scrolled up fast from its end to its first message, with its pages loading, dropped 37 and 31 of about 378 frames on Virtuoso, against 9 and 10 now. A shorter fast scroll stops where the scroll stops, after loading one page, where the first version of this list kept loading pages up to the first message.

The cost is the jump far back: every row between the oldest loaded one and the target mounts in one frame, where Virtuoso mounted only those in view. Mounting a row was already the cost ADR-0006 found, Markdown and layout, not the list.

## Considered options

- **Keeping Virtuoso and guessing heights closer**: rejected because any guess leaves a correction from script for each row that differs, which is what the user saw.
- **virtua and TanStack Virtual**: rejected as in ADR-0006, since they guess heights too and keep the same correction.

## Revisit if

A jump or a page load freezes the window in a session users keep open: rows then mount in several frames, or rows far from the view leave the page again.

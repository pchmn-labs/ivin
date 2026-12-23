# child-sessions

A session's parent and child sessions, on one line docked on the composer: the `composer.above` slot (contribution `child-sessions/line`, `order` 10 so an approval or a question stays above it), drawn with the host's `LineSheet` as the background tasks' line is. Nothing shows for a session with neither.

With one of them, the line names it with its status, and a click opens it. With several, the line counts them, shows their marks (the parent, then those that wait for the user, then the others) and how many need the user, and unfolds a list: the parent, then the children, oldest first. The parent comes from `useParentSession`, archived or not, and is left out while the composer's sheet names it, before the first message (`useTellParent`); a click on an archived parent restores it (`useRestoreSession`), then opens it, and a failed restore shows under the line. An archived or deleted child leaves the line; one whose work ended stays.

The list starts folded and the fold is kept by session, so it survives a session switch; while the agent waits for the user it has a fold of its own, folded at first, as the background tasks' list. The order, the counts and the status texts are in `src/rules/family.ts`. The `child-sessions-line` and `child-sessions-row` test ids are read by tests.

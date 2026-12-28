# Tab

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `tab` module. The design shared by every module is in [the architecture](README.md).

- A tab stores its project and position, so a single bar for all projects can later be a view over the same rows.
- A child session's tab opens right after its parent's tab and the tabs of the parent's descendants next to it, without being selected; the window then selects one the user created.
- A view never opens out of sight: opening one outside any session first closes the settings page and any `window` view shown, after their close confirmation.
- Sub-views, and views in the side column, the sheet or a dialog, belong to the session's working folder: they close when the session moves to another one. The server drops stored sub-views of another folder whatever moved the session, and the UI keys them by session and working folder.
- An equal view already open in any placement is selected where it is; in the side column, it unfolds and the column shows. The server stores sub-views and the side column's views, and holds an equal view in only one of the two: opening it in one takes it out of the other.
- A view a plugin's server half opens follows its placement setting and default between a sub-view and the side column. The sheet and dialogs live in the window only, so a view placed there opens as a sub-view.
- "Move to" is not a close, so it never asks the view's close confirmation. A move of the session the agent makes cannot ask either.
- Closing a tab or its project closes its session's [terminals](terminal.md), whatever the setting. Close all, others, left and right skip any tab that would ask first (a working agent, a busy terminal, unsaved edits). Closing a project does not ask.
- A tab group's tabs always stand side by side: every change of the bar goes through the rules of `@ivin/contracts/tab-groups`, which the server and the window's optimistic update share. A tab placed between two of a group goes after the group.
- A group is deleted with its last tab. Until then, a closed session remembers it and goes back to it when reopened. Closing the project closes its tabs, so it deletes its groups.
- A child session opens in its parent's group, or in a new one named after the parent's title at that time. A parent the user took out of a group, or ungrouped, gets no new group for its later children, until it is in a group again.
- Several tabs can be selected together, the shown one always among them. The selection lives in the window, is shared by the tab bar and the Sessions list, and ends when another tab is shown. A group action moves all its tabs in one call, so a group never exists half made.
- Move tab left and right never change a tab's group; dragging it and its menu do.

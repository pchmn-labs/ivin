# Transcript

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `transcript` module. The design shared by every module is in [the architecture](README.md). Plugins render transcript items; they don't re-derive them from events.

## Owning the transcript

- The other harnesses have no equivalent of Claude's JSONL, and annotations and plugins need event ids that don't depend on a provider's file. Plugins, search and the UI read one store with one shape, and ivin keeps events providers drop or rewrite (approvals, steering, interruptions, timings).
- Providers keep their own files for resuming: ivin stores the provider's session id and resumes through it. ivin's copy is for display and plugins, never fed back to the agent. When the two diverge (a session resumed in a terminal, a Claude `/compact`), the provider's files win for the agent.
- A session's recording is for an agent debugging ivin: nothing reads it back to derive events or items, or to resume the agent. It is written beside the log, outside the database the UI reads, and kept within a size limit per file and for the folder.

## Stored items

- Each item is stored in the same transaction as the event that creates or changes it.
- Stored items carry the version of the derivation rules (`ITEMS_VERSION`): a change to the rules that alters stored items bumps it, and a session with older items gets them derived again from its events. A tool call's `kind` is computed on each read, so a change to the harness's tool table needs no new version.
- When a turn or run ends with approvals or questions open, each one is closed as unanswered, and a running tool call an approval was for fails. A session left working or waiting at startup gets the same. A plugin's approval is also closed as unanswered when the agent cancels the agent tool call that asked for it ([ADR 0042](../adr/0042-a-plugins-approval-belongs-to-the-agent-tool-call-it-was-asked-in.md)).
- The session's usage is read apart from the pages, so it does not depend on which pages the window holds. ivin keeps no table of model sizes: the context's size and model come from the harness.
- Claude sends `compacting` twice for one compaction, so a start while one is open adds nothing.
- OpenCode reports a compaction's start and end in `session_info_update`. Antigravity reports nothing over ACP: a `/compact` prompt opens its compaction and the turn's end closes it, and a compaction it makes on its own is read from the checkpoint step of its transcript. The sizes Antigravity reports during a `/compact` turn still count the old history, so they are dropped.
- Neither ACP agent reports the context's size after a compaction. The session's usage has no size while the last completed compaction without one is newer than the last size reported, and the counter shows "Compacted".
- A pasted text is part of its message's `text` ([ADR-0023](../adr/0023-a-long-pasted-text-travels-in-the-message-text-and-opens-as-a-view.md)), so an `[Image #N]` inside it stays text.
- A quote is part of its message's `text` too, in a block that names the item it comes from ([ADR-0051](../adr/0051-a-quote-is-a-block-in-the-message-text-that-names-the-item-it-comes-from.md)).
- A file that is not an image is copied beside the database when the user adds it, and the message's `text` names the copy in an `<attached-file>` block ([ADR-0031](../adr/0031-attached-files-are-copies-beside-the-database-named-in-the-message-text.md)). The images' Storage settings count and delete the copies with the images; deleting a session deletes its copies.
- The composer's history of sent messages reads an index of user messages by session and time, so other projects' events are never read.
- A drawing is an item of its own, recorded by the server when the agent calls `show_visual`, so it does not depend on how a harness reports the call. A drawing with the title of an earlier one of the same turn takes its place. How its HTML is isolated: [ADR-0053](../adr/0053-an-agent-writes-a-drawing-in-html-and-ivin-shows-it-in-an-isolated-frame.md).
- A to-do list has no item of its own. The harness provider turns a tool call into a change of the list (`todoChange`), and the server stores on that call's item the whole list as the call left it (`todos`), one list per agent. An agent's current list is the one on its last such call. Claude Code's agents share one list: when another agent changes a to-do, the new list goes beside the first one (`latestTodos`), so the steps stay with the to-do they were made for.
- Closing an unfinished list stores a `todo_list_closed` event that names that last call, and marks its item `todosClosed`. The agent's next change is on another call, so the list shows again.
- A tool call leaves the server shortened: its `output` is the start of the output with `outputSize`, long strings in `input` share one `SHORT_TEXT_LIMIT` budget and keep their start with their sizes in `inputSizes`, and a completed Edit, MultiEdit or Write carries its file's counts in `fileChange`, counted when its item is derived. A running call keeps its input whole until its result arrives. The stored event stays whole. The transcript events sent to plugin workers carry the same shortened payloads; the plugin API passes the shortened tool call to slots, and `useReadToolCall` and a server half's `ctx.transcript.getEvent` read the whole one through `transcript.getToolCall` and the stored event.

## In the window

- A tab's transcript stays fed while the tab is open. With no view on screen it keeps only its last page, when its view closes and each time an item arrives, whether the tab was shown or not. One left scrolled back keeps one page above the place the user left and everything below it, until more than four pages arrive after its view closed: it then reopens at its end with its last page. A jump to an item keeps the pages it loaded until the view has scrolled to it. The view on screen is never trimmed: rows above the viewport would move under the reader.
- `TranscriptView` draws every loaded row in a plain list ([ADR-0026](../adr/0026-the-transcript-draws-every-loaded-row-and-the-browser-skips-those-away-from-the-view.md)). A row the user folds, or that a jump brought to the top, is held in place until the user scrolls.
- The column of message marks is read from the server at open, so it never depends on which pages are loaded.
- A jump loads every item from the target's page to the oldest loaded one, so the window still holds one run of items.
- The selection menu reads the selection when the user finishes selecting, because a row that redraws while the agent streams must not close the menu. During the drag, the text of each covered item is recorded, since a turn's row is drawn anew when its first items load.
- Neither the row of actions under a message appearing nor a turn ending moves the list: both reserve their height.
- Copying a message with images also puts HTML on the clipboard, so pasting it into the composer brings the images back.
- Transcript rows stay cheap: a row reads no view state but whether its task's view is the one shown.
- What a row says of a call to one of ivin's agent tools comes from the UI half of the plugin that serves the tool (`ctx.agentTools.describe`), so an outside plugin's tools read as well as a built-in one's. The window finds the tool from the name each harness gives it when it draws the row, so nothing is stored and past sessions read the same.
- The calls that change a to-do list are not drawn, unless they failed. The turn's work is built with its to-dos, so a heading and its steps are placed in one render.
- A closed tool call row holds only the shortened item, with its counts for an Edit or Write. Opening the row or its change preview reads the whole call with `transcript.getToolCall` and builds its diff then; the end-of-turn list reads its changed files' whole calls when a preview or outside diff opens. Text past the cut of a closed row is not in the page until the row opens, so searching the page finds only the text the row shows.
- A changed file outside the working folder is not diffed by the server: its diff is computed from the tool calls and its file opens read-only ([ADR-0015](../adr/0015-the-file-view-reads-a-file-outside-the-working-folder-read-only-when-the-user-opens-it.md)).

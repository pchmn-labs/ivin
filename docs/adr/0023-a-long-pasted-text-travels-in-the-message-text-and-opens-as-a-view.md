# A long pasted text travels in the message's text and opens as a view

A text pasted into the composer that is longer than 20 lines or 3000 characters (**pasted text**) is not put in the field: 20 lines already take most of the composer, and a JSON of a few thousand lines froze the window, because Chrome's `insertText` takes seconds for it. The field holds a marker instead (a pill with the text's size), the draft's strip shows a tile with the text's first lines, and the user removes either one to remove the text.

The text stays in the message's `text`, as a block the agent reads as it is:

```
<pasted-text chars="3604">
…the text…
</pasted-text>
```

`chars` is the text's length, so the end of a block is found whatever the text holds, including a closing tag. A tag that is not followed by exactly `chars` characters and the closing tag stays plain text. `@ivin/contracts/pasted-text` holds the format, which the window and the server share. The draft, a message sent while the agent works, a message put back in the field after a stop, and the stored transcript all carry the block, so none of them has a new field, table or RPC. The window draws the block as a marker in the bubble, with a tile under the text, and a click on either opens the text as the `messages/pasted-text` view, with `{ text }` as its parameters. The view is a dialog by default, and the user can move it to the sheet or a sub-view, like any view ([ADR-0017](0017-a-plugin-declares-its-views-in-its-manifest-and-the-app-picks-where-a-view-opens.md)). The server's session title leaves the block out, and the Claude harness keeps an `[Image #N]` written inside a block as text. Opened as a sub-view, the text is part of the view's parameters, so it is stored with the tab's views until the server starts again (`restore: false`).

## Considered options

- **Stored like an image, as a file beside the database with a row and a marker**: rejected for a first version because it adds a store, a schema, an RPC and a deletion setting for a text the transcript can already hold. The cost of the chosen way is that a page of the transcript carries the whole text of each message that has one.
- **A `pastes` field next to `text` in the message and in `session.sendMessage`**: rejected because every place that copies a message (draft, pending messages, a stop that puts them back) would need the field too, and a message with a marker but no paste would be possible.
- **Writing the text to a file in the project and sending its path**: rejected because it leaves files in the user's project, and the agent would have to read the file as a tool call.

## Revisit if

A page of the transcript is slow to load or to draw because of its pasted texts, or the texts the users paste grow past what a message's text should hold: the text then moves to a file beside the database, as images did ([ADR-0005](0005-sent-images-are-files-beside-the-database-served-to-the-window-by-the-desktop-app.md)).

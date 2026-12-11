# A long pasted text travels in the message's text and opens as a view

A text pasted into the composer that is longer than 20 lines or 3000 characters (**pasted text**) is not put in the field: 20 lines already take most of the composer, and a JSON of a few thousand lines froze the window, because Chrome's `insertText` takes seconds for it. The field holds a marker instead.

The text stays in the message's `text`, as a block the agent reads as it is:

```
<pasted-text chars="3604">
…the text…
</pasted-text>
```

`chars` is the text's length, so the block's end is found whatever the text holds, a closing tag included. The draft, pending messages and the stored transcript all carry the block, so none of them needs a new field, table or RPC. The window opens the text as a view.

## Considered options

- **Stored like an image, as a file beside the database**: rejected for a first version because it adds a store, a schema, an RPC and a deletion setting for a text the transcript can already hold. The cost is that a page of the transcript carries the whole text of each message that has one.
- **A field of its own next to `text`**: rejected because every place that copies a message would need it too, and a message with a marker but no text would be possible.
- **Writing the text to a file in the project and sending its path**: rejected because it leaves files in the user's project, and the agent would need a tool call to read it.

## Revisit if

A page of the transcript is slow to load or draw because of its pasted texts: the text then moves to a file beside the database, as images did ([ADR-0005](0005-sent-images-are-files-served-to-the-window-by-the-desktop-app.md)).

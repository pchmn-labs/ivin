# Attached files are copies beside the database, named in the message's text

A file that is not an image is copied beside the database when the user adds it to the draft, to `files/<session>/<uuid>/<name>`. The message's `text` carries a block naming the copy:

```
<attached-file bytes="2048">/…/files/<session>/<uuid>/report.pdf</attached-file>
```

The agent reads the path with its own tools. The block lives in the text, as pasted text does ([ADR-0023](0023-a-long-pasted-text-travels-in-the-message-text-and-opens-as-a-view.md)), so the draft, pending messages and the transcript need no new field, table or RPC beyond the one that copies the file. A file over 50 MB, a folder or an unreadable file is refused.

The copy is made when the file is added, so a refusal shows at once; the cost is that a file removed from the draft before sending keeps its copy until the user deletes stored files.

The copies are deleted only when the user asks, from the images' Storage settings, with the same selection (older than N days, sessions with no tab). Deleting a session deletes its copies.

## Considered options

- **The original's path in the message**: rejected because the user may move or delete the file after sending, and the agent would find nothing when it reads it later.
- **A field next to `text`, with rows and numbers like images**: rejected for ADR-0023's reason: every place that copies a message would need it too.
- **The file's bytes sent to the agent**: rejected because the harnesses read only images; any other file reaches the agent as a path to read.

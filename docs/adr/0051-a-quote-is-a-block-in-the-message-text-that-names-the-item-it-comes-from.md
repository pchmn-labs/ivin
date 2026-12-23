# A quote is a block in the message's text that names the item it comes from

The user quotes a message, or text selected in the transcript, in the composer. The quote is a block in the message's `text`:

```
<quoted-text chars="42" from="agent" item="msg_01" start="120" end="162">
…the text…
</quoted-text>
```

The agent reads the whole text and who wrote it. `item` is the transcript item, and `start` and `end` are offsets in the message as drawn, so the window can jump back to the passage and light it. A whole message has no offsets. A text that no message holds alone, such as a tool call's output, has no `from`.

The block lives in the text, as pasted text does ([ADR-0023](0023-a-long-pasted-text-travels-in-the-message-text-and-opens-as-a-view.md)), so the draft, pending messages and the transcript need no new field, table or RPC. One function of the plugin API (`splitBlocks`) reads both kinds of block for the server, the window and the plugins, so a block written inside another one stays its text. An `[Image #N]` stays in the quoted text too, because it tells the agent which image the passage is about.

## Considered options

- **Markdown `>` lines typed in the field**: rejected because a long quote fills the composer, and nothing leads back to the passage.
- **A card above the field**: rejected because with several quotes the user could not write an answer under each.
- **The item's id without the text**: rejected because the agent does not know ivin's items.

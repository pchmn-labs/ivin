# messages

The default rendering of the transcript's messages and thinking, in the `transcript.message` slot (contribution `messages/default`). Another plugin takes it over with `replaces: "messages/default"`. The host's `MessageText` and `Markdown` it renders draw the `textReferences` other plugins add, such as the `github` plugin's `#45` chip.

It also declares the view `messages/pasted-text` (`{ text }`), which shows a text the user pasted into the composer in a code block with Copy. It opens in a dialog by default, and the user can move it to the sheet or a sub-view.

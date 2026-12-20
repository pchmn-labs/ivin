# messages

The default rendering of the transcript's messages and thinking, in the `transcript.message` slot (contribution `messages/default`). Another plugin takes it over with `replaces: "messages/default"`. The host's `MessageText` and `Markdown` it renders draw the `textReferences` other plugins add, such as the `github` plugin's `#45` chip.

It draws a `compaction` item as one line, and an assistant message that parses as the answer to `/usage` (its "Current … : N% used" lines) as the host's `UsageReportCard` (`parseUsageReport`, shared with the `usage` plugin): a `MeterCard` with a meter for each limit and the time left before it resets, amber from 60 % and red from 80 %, with the agent's tips and lists folded under it as a Markdown table for each list. Antigravity's answer (its "… Limit Remaining: N%" lines) gets one such card per model group, with a meter for each limit, the hourly one first, showing its share used. It has no meter for the context, which the composer status already shows.

It also declares the view `messages/pasted-text`, which shows a text the user pasted into the composer in a code block with Copy: `{ text }` for a paste still in the draft, `{ itemId, index }` for the paste at that index in a sent message, read through `useTranscriptItems`. It opens in a dialog by default, and the user can move it to the sheet or a sub-view.

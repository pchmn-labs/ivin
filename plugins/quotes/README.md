# quotes

Lets the user quote a whole message, or the text selected in the transcript, in the session's composer.

It adds two transcript actions: "Quote" on a message and "Quote selection" on a selection. Both call the host's `useQuoteInDraft`, which owns the rest: the block the quote travels in, its tile in the field and in the sent message, and the jump back to the quoted text.

One selection makes one quote (`src/rules/quote-of-selection.ts`). Within one message it keeps where the text stands, so the jump lights that part. Across several messages, or in a tool call, it names the first item only.

A transcript action runs outside React, so it reaches the host's act through the `window.overlay` component (`src/ui/quotes-overlay.tsx`), mounted while a project is open.

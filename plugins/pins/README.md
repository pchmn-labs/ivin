# pins

Lets the user pin a whole message, or a part of one, in a session's transcript, and find the pins again from the column of marks. A pin is for moving around one session: it is not sent to the agent and not listed across sessions.

Each pin is one annotation of kind `pin` on the session, written by the server half (`pins.add`, `pins.toggle` for a whole message, `pins.remove`): the message's `itemId`, `position` and `role`, when it was sent (`at`), and either the pinned part (`range`: its offsets in the message's drawn text and its text) or, for a whole message, the start of its text (`excerpt`). `src/rules/pins.ts` reads them back in transcript order and leaves out one that does not hold a pin.

The UI half contributes:

- a `message` transcript action, "Pin", drawn as "Unpin" with the filled pin while the message is pinned whole, and a `selection` action, "Pin selection", which pins each message part of the selection;
- `transcriptMarks`: the turns holding a pin take the marked colour;
- `messageMarks`: a whole pinned message shows the filled pin in its gutter, and by its bubble in its mark's card; a click unpins;
- `highlights`: each pinned part, with an "Unpin" action;
- `transcript.markCard`: the turn's other pins, in place of the start of the answer;
- a session action, "Pins", whose icon counts the pins and whose card lists them; a click jumps to a pin and lights it, the x removes it;
- "Next pin" and "Previous pin" (`pins.next`, `pins.previous`), with no default key, going round from the pin jumped to last.

A transcript action runs outside React, so it reaches the server half's methods and the jump through the `window.overlay` component (`hooks/use-acts.ts`), mounted while a project is open.

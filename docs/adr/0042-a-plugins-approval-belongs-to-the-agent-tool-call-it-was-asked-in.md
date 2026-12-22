# A plugin's approval belongs to the agent tool call it was asked in

An approval that a plugin's method or a mini-app's command handler asks for while it answers an agent tool call belongs to that call: when the agent cancels the call, or its `ivin mcp` closes, the approval is left unanswered and resolves with null. The handler does not pass anything for this: the plugin host and `@ivin/app` know which call each handler runs in and send it with the approval. Each handler also gets the call's `signal`, so it can stop the rest of its work.

## Considered Options

- **Close every approval the plugin opened in the session**: rejected, because it also closes the approvals of the plugin's other calls running in that session.
- **A `signal` option on `approvals.request` alone**: rejected, because every existing handler would have to change before its approvals closed on a cancel.

# ivin reads the account's usage by running `/usage` in a separate harness process

The user wants to read their account's usage at any time, without sending a message. Sending `/usage` as a message creates a worktree in a new session, and while a turn runs it becomes a steer that the agent reads as text. So the server starts a short-lived process of the session's harness through its `HarnessProvider`, in the project folder with no worktree, sends it `/usage`, keeps the assistant text until the turn ends, and stops the process. The process gets an id of its own, not the session's, and nothing it emits is written to the database: the session's run, transcript and provider files stay as they were. The action is offered only when the harness lists `usage` among its agent commands.

## Considered options

- **ivin reads each provider's quota itself**: rejected because Claude Code and Antigravity have no documented source for it.
- **Running `/usage` in the session's own process**: rejected because a working agent turns it into a steer.

Revisit if: a harness offers its usage through its protocol or an API, or starting a harness process takes long enough that the user waits on it.

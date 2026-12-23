# An agent or the user creates a child session on any harness, and it reports to its parent by message

A session creates a **child session** in its project, on the harness, run options and working folder picked for it: the agent with the agent tool `create_session` or `ivin session create`, the user with an action in the window. A harness's own subagents stay on that harness and end with its agent, while a child session can run on another harness, shows its work, takes messages from the user and outlives the turn that created it. The same tool serves a review and an implementation, since only the message and the working folder differ.

An agent's creation waits for an approval in the parent's transcript, which shows every choice, because the child uses the account and may run in a mode that never asks. "Always allow" has its own setting, apart from the one for messages. A session that is itself a child always asks, so no setting lets sessions create each other in a chain unseen. The child takes the user's default run options for its harness unless the agent asks for others.

The child stores its parent, and that link lets the two message each other without the approval of [ADR-0045](0045-an-agent-lists-reads-and-messages-the-other-sessions-of-its-project-and-sending-asks-an-approval.md); its chain depth limit still applies. Nothing comes back by itself: ivin adds to the child's first message the instruction to tell its parent when it is done or blocked.

## Considered options

- **The end of the child's first turn sent back to the parent**: rejected because that turn may end on a question, and the child knows best when it is done and what to say.
- **A child never has more rights than its parent**: rejected because each harness has its own permission modes, with no common order to compare them.
- **The parent's transcript copied into the child**: rejected because it costs a lot and carries over badly between harnesses; the parent writes a message, and the child can read the parent with `read_session`.
- **A new worktree always started from the parent's last commit**: rejected because most delegated work stands on its own; it starts from the default branch of `origin` unless the agent asks for the parent's commit.
- **Children archived with their parent**: rejected because it would stop agents at work; they continue, and a message to the archived parent fails with a reason.

## Consequences

- A child that forgets to report, fails or waits on the user tells its parent nothing: the user sees its status in the window, and the parent's agent reads it with `list_sessions`.

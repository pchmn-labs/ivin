# An agent lists, reads and messages the other sessions of its project, and sending asks an approval

ivin's MCP server gives every agent `list_sessions`, `read_session` and `send_to_session`, with the CLI commands `ivin session list`, `read` and `send` running the same code, as `link` and `rename_session` do. They reach the sessions of the calling session's project, not archived ones. Listing and reading ask nothing. Sending starts a turn in the receiving session with that session's run options, which may skip every approval, so each send waits for an approval in the sending session's transcript: allowed toward that session until the sending session is archived, or always, which sets `agents.sessionMessages` from `ask` to `allow`. A session and its child session need no approval between them ([ADR-0051](0051-an-agent-or-the-user-creates-a-child-session-on-any-harness-and-it-reports-to-its-parent-by-message.md)). `ivin session send` run outside a session, or in a session whose agent is not at work, as from its terminal, is the user's own command and asks nothing; from a session, the message still names it as its sender.

A message keeps its **sender**: the session, plugin or mini-app that sent it, shown on it in the receiving transcript; a message from a session also reaches the agent with a line naming that session and its id. Nothing comes back by itself: the receiving agent answers only by sending a message of its own. Each message a session sends carries its **chain depth**, one more than the message that opened the sending turn. By default nothing limits it; a depth set in the settings makes a send past it ask an approval, so a long exchange between agents is the user's choice, not an arbitrary cap.

## Considered options

- **Sending without an approval**: rejected because the receiving session may run in a mode that skips approvals, so one agent would act through another without the user's say.
- **Every project's sessions**: left out for now, as a mini-app's run stays in its project ([ADR-0036](0036-a-mini-apps-channel-offers-what-a-plugins-server-half-reaches-and-can-send-a-message-to-a-session.md)); widening it later breaks nothing.
- **A count of messages from other sessions since the user's last message**: rejected because a session that hands out work and gathers each report would hit it without any loop.
- **A chain depth limit on by default**: rejected because a long exchange between agents is legitimate, and the user sees both sessions working.
- **The end of the receiving turn sent back to the sender**: rejected because every message would start a turn on each side, and the receiving agent knows best whether and what to answer.
- **A plugin offering these tools**: rejected because a message's sender and chain depth belong to the session module and its transcript.

## Consequences

- A message from a plugin or a mini-app shows its sender too, where it looked typed by the user before.

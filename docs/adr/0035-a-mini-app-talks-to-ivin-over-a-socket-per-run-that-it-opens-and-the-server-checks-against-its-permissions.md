# A mini-app talks to ivin over a socket per run that it opens, and the server checks each call against its permissions

A running mini-app's backend and ivin talk both ways: the mini-app shows a notification, puts a text in a session's composer or lists the project's sessions, and ivin runs the mini-app's declared commands and sends it the theme and the sessions' status changes. For each run, the server listens on a unix socket of its own and gives the process its path and a token in `IVIN_APP_SOCKET` and `IVIN_APP_TOKEN`. The mini-app's backend opens the connection and sends the token first; messages are JSON-RPC 2.0, one per line, in both directions.

The server checks every call from the mini-app against the `permissions` of the manifest the run started with, where the call enters the server, so a mini-app that skips the `@ivin/app` SDK meets the same check. As for a plugin's server half ([ADR-0011](0011-a-plugin-declares-the-harness-exec-and-fetch-calls-it-makes.md)), the permissions limit the channel only: the process reads files and the network without them. Every call from ivin has a timeout and no UI waits on one. A closed connection marks the channel as gone; the process's state still comes from the process ([ADR-0033](0033-the-server-runs-a-mini-apps-process-with-electrons-node-while-a-page-holds-it.md)), and a process that connects again replaces the earlier connection.

## Considered options

- **ivin calling the mini-app over HTTP on its port**: rejected because a `background` mini-app may have no HTTP server, and ivin would have to find its routes.
- **The CLI socket with mini-app RPCs added**: rejected because that socket serves every agent, and a mini-app's calls are checked against its own manifest, not against the CLI's list.
- **Sending a message to a session for the mini-app**: rejected because a text from a mini-app reaches the agent only when the user sends it.

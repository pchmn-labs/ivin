# The UI writes the error messages users read, and the server writes raw errors to a log file

The server fails with typed errors, never with text meant for the user. The UI turns each one into a message for the action that failed, and shows it where the user acted. The raw error never reaches the screen: it goes to a log file the agent debugging ivin reads with `ivin logs`.

Two outputs are shown as they are, under the UI's own message: an error the harness reports in a session, and the output of git when it refuses something, because the user fixes the problem from it.

## Considered options

- **The server sends the message to show**: rejected because the wording would be split between the server and the UI, and the server would carry text that depends on the screen.
- **Raw errors in the console only**: rejected because an agent cannot read the window's DevTools console.

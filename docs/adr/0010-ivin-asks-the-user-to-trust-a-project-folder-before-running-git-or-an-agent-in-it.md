# ivin asks the user to trust a project folder before it runs git or an agent in it

A repository's own `.git/config` can name commands git runs for ivin (filters, hooks, `core.sshCommand`, a `!` credential helper), and a folder copied with its `.git` can carry them. An agent has the same problem: ivin starts Claude Code with `-p`, which skips its own trust question, so the folder's hooks and MCP servers would run without asking.

So ivin runs neither git nor a session in a folder until the user trusts its project. The server refuses, not only the UI, so a forgotten call path is refused instead of running git. The trust covers the project's worktrees and is never asked again.

In every repository, trusted or not, ivin also turns off the settings whose commands nothing it does needs: the fsmonitor, external diff and textconv, hooks on reads, and the `ext` protocol on fetches. A commit, a checkout or a merge the user asked for keeps the repository's hooks, as git itself would.

## Considered options

- **Overriding `filter.*`**: rejected because it would break Git LFS.
- **Overriding `core.sshCommand` and `credential.helper`**: rejected because in a trusted repository they come from the user's own setup, and a fetch needs them.
- **Asking again when `.git/config` changes**: rejected because ivin, the agent and the user change it all the time.
- **Gating git only**: rejected because the agent runs the folder's own hooks and servers too.

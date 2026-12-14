# A harness that speaks ACP runs on one shared ACP provider, which its own module extends

ivin needs to run harnesses other than Claude Code, starting with OpenCode. OpenCode, like a growing number of agent CLIs, speaks the Agent Client Protocol (ACP) over stdio. So `packages/harness` has one `acp` module, a `HarnessProvider` for any agent that speaks ACP, and each such harness gets its own module (`opencode`) that names the command to start and adds what only that harness offers: a small model for titles, its `_meta` extensions, or later its own API for a feature ACP lacks. Whatever neither ACP nor the harness offers takes the port's empty answer (`null`, `false`, nothing), and the UI hides it.

## Considered options

- **OpenCode's own API (`opencode serve`) as the base**: rejected because it serves OpenCode only, while the ACP provider serves every ACP agent; the `opencode` module can still reach it for one feature at a time.
- **A generic `acp` harness configured with a command**: rejected because each agent differs in run options, titles and extensions, and the user picks an agent by its name, not by its protocol.

Revisit if: ACP stops being where agent CLIs converge, or OpenCode drops `opencode acp`.

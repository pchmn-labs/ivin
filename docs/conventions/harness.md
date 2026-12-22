# Code layout: `packages/harness`

Reasons: [ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md). Rules shared with every package: [README](README.md).

```
packages/harness/src/
  index.ts              the entry point: the HarnessProvider port and one Layer per provider
  modules/<provider>/   claude, acp, opencode, scripted
    rules/              provider output line → transcript events; what a tool call did, in the port's terms
    adapters/           the process and its stdio
  shared/               HarnessProvider, HarnessError, what every provider reads
```

- A module is a provider, named by its `HarnessProvider` id. `acp` is the provider of any agent that speaks ACP, and a harness built on it (`opencode`, `agy`) names its command and adds what only it offers ([ADR-0030](../adr/0030-a-harness-that-speaks-acp-runs-on-one-shared-acp-provider-which-its-own-module-extends.md)). `rules/` decode a provider line with `effect/Schema`, synchronously, and are tested on recorded provider output kept as fixtures.

## Recording a fixture

A Claude fixture is recorded with `pnpm record:claude <fixture-name>`, never with a `claude -p` run of your own: it uses the harness's own arguments and redacts the account and home folder. An OpenCode fixture is recorded with `pnpm record:opencode <fixture-name>`, and an Antigravity fixture with `pnpm record:agy <fixture-name>`; both keep both sides of the ACP conversation and redact the home folder, the signed-in providers' models and the user's commands. A subagent's transcript fixture (`subagent-transcript.jsonl`) is copied from `~/.gemini/antigravity-cli/brain/<subagent>/.system_generated/logs/transcript_full.jsonl` after a `pnpm record:agy` run, with the run's folder replaced by `/tmp/ivin-record`. A recording runs a real agent on the user's account and costs tokens.

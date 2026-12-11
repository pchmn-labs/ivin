# Code layout: `packages/harness`

Reasons: [ADR-0001](../adr/0001-code-grouped-by-subject-and-layered-by-test.md). Rules shared with every package: [README](README.md).

```
packages/harness/src/
  index.ts              the entry point: the HarnessProvider port and one Layer per provider
  modules/<provider>/   claude, codex, acp, scripted
    rules/              provider output line → transcript events; what a tool call did, in the port's terms
    adapters/           the process and its stdio
  shared/               HarnessProvider, HarnessError, what every provider reads
```

- A module is a provider, named by its `HarnessProvider` id. `rules/` decode a provider line with `effect/Schema`, synchronously, and are tested on recorded provider output kept as fixtures.

## Recording a fixture

A Claude fixture is recorded with `pnpm record:claude <fixture-name>`, never with a `claude -p` run of your own: it uses the harness's own arguments and redacts the account and home folder. A recording runs a real agent on the user's account and costs tokens.

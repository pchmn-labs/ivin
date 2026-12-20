---
name: code-review
description: "Find what the changes since a fixed point (commit, branch, tag, or merge-base) would break once merged: bugs, regressions, drift from the ticket. One sub-agent with a fresh context reviews the diff and verifies each finding before reporting it. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\"."
---

Find what the diff between `HEAD` and a fixed point would break once merged. Style is the linter's job, not this review's.

1. **Pin the fixed point** the user gave (a SHA, branch, tag, `main`); ask if there is none. Check that it resolves (`git rev-parse`) and that `git diff <fixed-point>...HEAD` is not empty. A diff of docs only gets no review: say so and stop. Config (a manifest, a CI workflow, a build setting) is reviewed, since it can break the build.
2. **Find the ticket**: an issue referenced in the commit messages, fetched through the tracker doc, or a path the user passed. With none, the ticket check is skipped; do not ask the user for one.
3. **Spawn one sub-agent** with a fresh context, on your strongest reasoning model (`model: "opus"` in Claude Code) whatever model this session runs on, or on a lighter model (`model: "sonnet"` in Claude Code) for a small, self-contained diff: under about 150 lines, with no change to a contract, the plugin API, a migration or concurrency. Give it the diff command, the commit list, the ticket, and the review notes the repo keeps (`docs/agents/review.md`, `CODING_STANDARDS.md`) when they exist. Its brief, under 400 words:
   - **Bugs**: edge cases (empty, missing, very large, concurrent input), errors left unhandled, races.
   - **Regressions**: callers of what changed, contracts across a process or network boundary, public and plugin APIs, stored data and its migrations.
   - **Drift from the ticket**: what it asked that is missing or built wrong, what the diff adds that it did not ask. A diff that adds a control, a screen state or on-screen information that neither the design of record nor the ticket's prototype shows: "UI built without a validated prototype".
   - **The repo's own risks and rules**, from its review notes.
   - Every finding gives the file and line and the concrete input or sequence of events that breaks. The caller already runs the linter, the type-checker and the tests: do not run `pnpm test`, `pnpm check`, `pnpm lint` or `pnpm typecheck`. Before reporting a finding, confirm it by reading the code along that path; run one targeted test file only when reading cannot settle a concrete finding. Drop what does not hold, and mark as plausible what can be neither confirmed nor ruled out.
   - Do not invoke `/code-review` or spawn other agents.
4. **Report** the sub-agent's findings, worst first, each with its failure scenario. When none survived, say so in one line.

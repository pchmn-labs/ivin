---
name: implement
description: "Implement a ticket or a spec end to end: branch, build, review, pull request. Use when the user asks to implement or build an issue (`implement #42`, `implémente 42`) or a spec."
---

Take the work from a ticket, a spec or the plan in the conversation to an open pull request. The repo's docs say how to fetch a ticket (fetch its spec too, if it has one), name a branch and write a pull request. How you build, and what you run to check it, is yours to decide.

What the user expects of the run, which the repo does not show:

- **UI no one has seen.** Before building, list what the work adds that the user sees or operates, each with where it is already shown: the design of record, the app, or the prototype the ticket names. When an item is shown nowhere, stop before building its UI and ask the user to run `/prototype` in this session; build the variant they choose. Do the same when the user rejects a UI you built, rather than offering design options in the conversation. A prototype made for earlier work shows only what it draws.
- **Prototype branch.** When the ticket names one, start from it and revert its commit last: the pull request keeps it in its history, the default branch never gets it.
- **Tests.** Test a behaviour only when it could break without anyone seeing it: logic, a contract between parts, a bug being fixed. Test it once, at the highest level that stays fast. What only the screen shows (layout, spacing, wording) is checked by looking, not by a test. While iterating, run the test files you touch; before the pull request, run `pnpm test:changed` and `pnpm test:slow-react` on the UI tests you add or change. Run all of `pnpm test` only for a change to `contracts`, `state`, `plugin-api` or the shared test setup.
- **Other sessions share the repo.** Revert a file with `git restore <path>`, never a whole-tree `git checkout -- .`.
- **Builders.** Keep small or tightly coupled work in this session. When work splits cleanly across separate workspaces or independent files (or a large mechanical refactor), design the contracts and plan here, then delegate the parts to fresh-context subagents on a lighter, cheaper model than yours (e.g. `model: "sonnet"` in Claude Code) with exact file paths, types and checks. Each builder owns its part's checks; verify the diff rather than redoing them.
- **Review.** Before the pull request, call the Skill tool with "code-review" on the branch since its merge-base with the default branch, and fix each finding or record why it stays.
- **Pull request.** Its body is for a human who reviews code an agent wrote: what changes, how risky the merge is, and each choice a reviewer may want to refuse (a criterion met differently or left out, an addition outside the ticket, something the user sees that no one decided). End on its URL; do not wait for its checks.

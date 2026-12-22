---
name: implement
description: "Implement a ticket or a spec end to end: branch, build, review, pull request. Use when the user asks to implement or build an issue (`implement #42`, `implémente 42`) or a spec."
---

Take the work from a ticket (and its spec), a spec or the plan in the conversation to an open pull request. The repo's docs give the conventions; what follows is what they do not say.

- **UI no one has seen.** Before building, list what the work adds that the user sees or operates, each with where it is already shown: the design of record, the app, or the ticket's prototype (one made for earlier work shows only what it draws). When an item is shown nowhere, or the user rejects a UI you built, stop, ask the user to run `/prototype` in this session, and build the variant they choose. Do not offer design options in the conversation instead.
- **Prototype branch.** When the ticket names one, start from it and revert its commit last: the pull request keeps it in its history, the default branch never gets it.
- **Tests.** `docs/conventions/README.md` says what gets a test. While iterating, run the test files you touch, and `pnpm test:slow-react <file>` on the UI tests you add or change. Run `pnpm test:changed` once, after the review's findings are fixed: it reaches every test that imports what you changed, and CI runs the same set again. When it fails, rerun only the files that failed, and fix those that fail again.
- **Other sessions share the repo.** Revert a file with `git restore <path>`, never a whole-tree `git checkout -- .`.
- **Builders.** Delegate only parts on separate files that can each be built and checked alone, once the contracts between them are written, to fresh-context subagents on a lighter model than yours. A builder owns its part's checks: read its diff, do not run them again.
- **End** on the pull request's URL; do not wait for its checks.

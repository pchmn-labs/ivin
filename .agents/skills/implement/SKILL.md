---
name: implement
description: "Implement a ticket or a spec end to end: branch, build, review, pull request. Use when the user asks to implement or build an issue (`implement #42`, `implémente 42`) or a spec."
---

Take the work from a ticket (and its spec), a spec or the plan in the conversation to an open pull request. The repo's docs give the conventions, and win where they differ from what follows.

- **UI no one has seen.** Build only UI the user has seen or agreed to: in the app, the design of record, the ticket or its prototype. Check what the prototype really draws. For anything else, or a UI they reject, stop and ask: `/prototype`, or a copy of something that exists.
- **Prototype branch.** When the ticket names one, start from it and revert its commit last: the pull request keeps it in its history, the default branch never gets it.
- **Other sessions share the repo.** Revert a file with `git restore <path>`, never a whole-tree `git checkout -- .`.
- **Builders.** Spawn subagents only for large parts on separate files that can each be built and checked alone, on a lighter model than yours (`model: "sonnet"` in Claude Code), each started with a fresh context window. A builder owns its part's checks: read its diff, do not run them again.
- **Review.** Before the pull request, call the Skill tool with "code-review" on the branch since its merge-base with the default branch, and fix each finding or record why it stays.
- **Pull request.** Its body tells a human reviewer what changes, how risky the merge is, and each choice they may want to refuse. End on its URL; do not wait for its checks.

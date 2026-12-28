# AGENTS.md

## Agent skills

### Contributions

When the user is not a maintainer (`gh repo view pchmn-labs/ivin --json viewerPermission` gives neither `ADMIN` nor `MAINTAIN`), read `CONTRIBUTING.md` before you change anything here: a feature is a plugin outside this repository, and a pull request only fixes a bug, corrects the docs, or adds to the plugin API what the maintainer agreed to in an issue.

### Issue tracker

Issues are tracked in GitHub Issues on `pchmn-labs/ivin`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

A change with no decision to record and no work to defer, that fits in one commit, skips the ticket and goes straight to a PR. Anything else gets its ticket first.

### Triage labels

State: `needs-triage`, `ready-for-agent`, `wontfix`. Category: `bug`, `enhancement`. Every issue carries one of each; an issue settled in conversation is born `ready-for-agent`.

### Domain docs

Single-context: one `GLOSSARY.md` for the domain's terms and `docs/adr/` for its decisions, at the repo root. `docs/agents/domain.md` says what to do when a change runs into an ADR.

### Docs

`docs/architecture/` is the design the code follows, one file per module, and `DESIGN.md` the design the UI follows. A PR updates one of them only when it changes a rule or a decision written there. `DESIGN.md` is written by hand: never regenerate it from the code.

`docs/conventions/` says how code is written. `docs/finished-features.md` lists what a feature the user sees is often missing.

### Tools

Run a tool through the root `package.json` script that wraps it, because the script carries the config; otherwise through `pnpm vp <command>` for Vite+, or `pnpm exec <tool>`, never `npx`. Run `pnpm install-app`, which replaces `/Applications/ivin.app`, only when the user asks. A fresh worktree without `node_modules` installs with `pnpm install --frozen-lockfile --prefer-offline`.

### Grilling

Ask each round of a grilling session through the `interactive-form` skill, unless the user asks for the terminal.

### Writing

Tickets, pull requests, ADRs, docs and questions use plain words and the glossary's terms: no metaphors, no terms of your own, each thing said once. A title names the concrete thing and what changes about it, so a reader new to the project understands it without opening it.

### Branching

One branch per ticket, `<type>/<issue-number>-<slug>` (`<type>/<slug>` without a ticket), in its own worktree under `.worktrees/`, cut from a fresh `origin/main` (work that builds on another branch, such as a prototype branch, starts from that branch): another session may be working in the main checkout. Commits never land directly on `main`.

### Tests

`docs/conventions/README.md` says what gets a test. While working, run only the test files you touch. Run `pnpm test:changed` once, after the fixes from the code review and the update from `main`, with nothing heavy (captures, typecheck, lint) beside it: the CI runs the same set again.

### Pull requests

One PR per ticket, against `main`, titled as a conventional commit, following `.github/pull_request_template.md`. Before opening or reviewing one, read `docs/agents/pr.md` (code review, e2e labels, review bots).

Everything written to the tracker, the code, the commits and the docs is in English.

### Design

Only the user starts a prototype, with `/prototype`. Read `docs/design/prototype.md` before building one: its rules win over the skill's.

Build a component on `@ivin/kit` or Base UI, whatever library a skill suggests.

### Code comments

Write a comment only for what the code cannot express (a constraint, a gotcha, a why), in English, in one line (two at most) directly on the line it protects. Design rationales belong in an ADR; delete any comment that repeats code, types, an ADR or a test name.

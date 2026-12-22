# AGENTS.md

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on `pchmn-labs/ivin`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

A change with no decision to record and no work to defer, that fits in one commit, skips the ticket and goes straight to a PR. Anything else gets its ticket first.

### Triage labels

The default vocabulary: `needs-triage`, `ready-for-agent`, `wontfix`, `bug`, `enhancement`. See `docs/agents/triage-labels.md`.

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

`docs/conventions/README.md` says what gets a test. While working, run only the test files you touch. Run `pnpm test:changed` once, when the code is final: the CI runs the same set again.

### Pull requests

One PR per ticket, against `main`, titled as a conventional commit, since a squash merge takes the title, with a body that follows `.github/pull_request_template.md` when the repo has one. Run the `code-review` skill on the branch before opening it, and fix each finding or say in the PR why it stays.

Everything written to the tracker, the code, the commits and the docs is in English.

### Review and end-to-end tests

The packaged app's end-to-end tests run on a pull request only with the `e2e:linux` or `e2e:macos` label: add it when the change can break what only the packaged app shows, or behaves differently on macOS.

The review bots run only when asked. Once a PR is ready, ask for one review when it touches concurrency, permissions or input from outside, stored data, or the plugin API: comment `@coderabbitai review`, with nothing else in the comment. It takes about 15 minutes. Comment `@macroscope-app review` instead, which takes about 2 minutes but is paid, only when the user is in a hurry or CodeRabbit does not answer or has reached its limit. Fix what breaks the ticket's behaviour, answer the rest in its thread and resolve it, and open a ticket for a real problem outside the ticket. Push the fixes together, and ask for one more review only if they changed more than the lines a finding pointed at.

### Design

Read `docs/design/prototype.md` before building a prototype: its rules win over the skill's.

Build a component on `@ivin/kit` or Base UI, whatever library a skill suggests.

### Code comments

A comment says what the code cannot (a constraint, a gotcha, a why), in English, on the line it protects, in one line by default, two at most. The reason for a design choice goes in an ADR, not a comment. Nothing already in an ADR, the glossary, the schema or a test name is repeated in one. Declarative config (YAML, JSON, TOML) gets none, unless it hides a coupling with another file, a setting left out on purpose, or a dependency on something outside the file. When in doubt, delete.

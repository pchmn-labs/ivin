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

Run a tool through the root `package.json` script that wraps it, because the script carries the config; otherwise through `pnpm vp <command>` for Vite+, or `pnpm exec <tool>`, never `npx`. Run `pnpm install-app`, which replaces `/Applications/ivin.app`, only when the user asks.

### Grilling

Ask each round of a grilling session (`grilling`, `grill-with-docs`) through the `interactive-form` skill rather than in the chat, unless the user asks for the terminal.

### Writing

Write tickets, pull requests, ADRs, docs and questions in plain words. A title names the concrete thing and what changes about it, so a reader who has never seen the project understands it without opening it. Use the glossary's terms and ordinary words: no metaphors, no terms of your own. Say each thing once.

### Branching

One branch per ticket, cut from `origin/main`: `<type>/<issue-number>-<slug>`, where `<type>` is the conventional-commit type of the work and `<slug>` is the kebab-cased ticket title. A ticketless change takes `<type>/<slug>`. Implementation commits land on that branch, never directly on `main`.

Start every branch in its own git worktree under `.worktrees/`, named after the branch, never by switching branches in the main checkout: another session may be working there. Cut it from a fresh `origin/main`, because a local `main` lags behind the PRs merged since; only work that builds on another branch starts from that branch.

### Pull requests

One PR per ticket or ticketless change, opened against `main`. Its title is a conventional commit, `<type>(<scope>): <subject>`, because a squash merge takes the title. Its body follows `.github/pull_request_template.md` when the repo has one.

The packaged app's end-to-end tests run on a pull request only with the `e2e:linux` or `e2e:macos` label: add it when the change can break what only the packaged app shows, or behaves differently on macOS.

Before opening the PR, run the `code-review` skill on the branch since its merge-base with `main`, and fix what it finds or say in the PR why you left it.

CodeRabbit reviews only when asked: comment `@coderabbitai review` once the PR is open. Fix what breaks the ticket's behaviour, answer the rest in its thread, and open a ticket for a real problem outside the ticket.

Everything written to the tracker is in English, whatever the language of the conversation: a ticket, a PR title, a PR body, a comment. The code, the commits and the docs are too.

### Design

`/prototype` is the user's own skill, launched by the user. An old prototype in git history is never a spec: `DESIGN.md` and the app are the design sources. A new UI library is the user's decision.

### Code comments

Write them in English, on the exact line they protect: one line by default, two only if each carries a fact of its own. A comment states something the code cannot (a constraint, a gotcha, a why), never a paraphrase of the line below it, never a receipt for a decision explained elsewhere. Design rationale belongs in `docs/adr/`, and nothing already written there, in `GLOSSARY.md`, in the schema or in a test name is repeated in a comment. When in doubt, delete.

In declarative config (YAML, JSON, TOML) the default is none. Only a cross-file coupling, a parameter deliberately left out, or an operational dependency the file cannot show earns one.

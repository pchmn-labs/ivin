# AGENTS.md

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on `pchmn-labs/ivin`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

A change with no decision to record and no work to defer, that fits in one commit, skips the ticket and goes straight to a PR. Anything else gets its ticket first.

### Triage labels

The default vocabulary: `needs-triage`, `ready-for-agent`, `wontfix`, `bug`, `enhancement`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` for the domain's terms and `docs/adr/` for its decisions, at the repo root. `docs/agents/domain.md` says what to do when a change runs into an ADR.

### Design of record

`docs/architecture/` is the design the code follows: one file per module of its Domain model, and `README.md` for the rest. `DESIGN.md` is the design the UI follows. A PR updates one of them only when it changes a rule or a decision written there, not for each screen or behaviour it touches; in `docs/architecture/`, it updates the file of the module the decision belongs to. `DESIGN.md` is written by hand: never regenerate it from the code.

### Conventions

`docs/conventions/` holds how code is written: `README.md` for every package, and one file for each of `apps/server`, `packages/harness`, `packages/ui` and `plugins`.

`docs/finished-features.md` lists what a feature the user sees is often missing.

### Launching ivin

The `launch-ivin` skill runs ivin and captures its screens, for the user or a pull request.

### Running scripts and tools

Run a tool through the root `package.json` script that wraps it, because the script carries the config. With no script for what you need, call Vite+ through `pnpm vp <command>`, and any other tool through `pnpm exec <tool>`, never `npx`.

`pnpm install-app` replaces `/Applications/ivin.app`: run it only when the user asks.

### Grilling

Ask each round of a grilling session (`grilling`, `grill-with-docs`) through the `interactive-form` skill rather than in the chat, unless the user asks for the terminal.

### Writing

Write tickets, pull requests, ADRs, docs and questions in plain words. A title names the concrete thing and what changes about it, so a reader who has never seen the project understands it without opening it. Use the glossary's terms and ordinary words: no metaphors, no terms of your own. Say each thing once.

### Branching

One branch per ticket, cut from `origin/main`: `<type>/<issue-number>-<slug>`, where `<type>` is the conventional-commit type of the work and `<slug>` is the kebab-cased ticket title. A ticketless change takes `<type>/<slug>`. Implementation commits land on that branch, never directly on `main`.

Start every branch in its own git worktree under `.worktrees/`, named after the branch, never by switching branches in the main checkout: another session may be working there. Cut it from a fresh `origin/main`, because a local `main` lags behind the PRs merged since; only work that builds on another branch starts from that branch.

### Pull requests

One PR per ticket or ticketless change, opened against `main`. Its title is a conventional commit, `<type>(<scope>): <subject>`, because a squash merge takes the title. Its body follows `.github/pull_request_template.md` when the repo has one.

The end-to-end tests of the packaged app run on a pull request only with the `e2e:linux` or `e2e:macos` label, and otherwise after the merge, on `main`. Add the label when the change can break what only the packaged app shows, or behave differently on macOS.

Before opening the PR, run the `code-review` skill on the branch since its merge-base with `main`, and fix what it finds or say in the PR why you left it.

Once the PR is open, comment `@coderabbitai review`: CodeRabbit does not review on its own. Fix what its review finds that breaks the ticket's behaviour, answer each other finding in its thread and resolve it, and open a ticket for a real problem outside the ticket. Push the fixes together, then ask for one more review only if they changed more than the lines a finding pointed at.

Everything written to the tracker is in English, whatever the language of the conversation: a ticket, a PR title, a PR body, a comment. The code, the commits and the docs are too.

### Design

`/prototype` is the user's global skill, launched by the user. An old prototype is read from git history, never as a spec: `DESIGN.md` and the app are the only design sources.

Motion goes through the `animate` and `choreograph` skills. A new UI component is built on Base UI and styled with plain CSS and `--iv-` tokens ([ADR-0002](docs/adr/0002-design-system-on-base-ui-and-css-custom-properties.md)); a new UI library is the user's decision.

### Code comments

Write them in English, on the exact line they protect: one line by default, two only if each carries a fact of its own. A comment states something the code cannot (a constraint, a gotcha, a why), never a paraphrase of the line below it, never a receipt for a decision explained elsewhere. Design rationale belongs in `docs/adr/`, and nothing already written there, in `GLOSSARY.md`, in the schema or in a test name is repeated in a comment. When in doubt, delete.

In declarative config (YAML, JSON, TOML) the default is none. Only a cross-file coupling, a parameter deliberately left out, or an operational dependency the file cannot show earns one.

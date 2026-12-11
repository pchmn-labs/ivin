# Issue tracker: GitHub

Issues live on GitHub, handled with the `gh` CLI. A new issue gets its state and category labels (`docs/agents/triage-labels.md`), and its body follows `.github/ISSUE_TEMPLATE/ticket.md`. Pass a multi-line body with `--body-file -` and a quoted heredoc: in zsh, backticks inside `--body "..."` run as commands.

What `gh` does not make obvious:

- **Sub-issue**: `gh issue create --parent <parent>`, or `gh issue edit <parent> --add-sub-issue <child>`.
- **Blocking**: GitHub's native issue dependencies, through `gh issue create --blocked-by <n>,<n>` or `gh issue edit <child> --add-blocked-by <blocker>`. Through `gh api`, the dependency and sub-issue endpoints take the issue's database id (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`), not its number or `node_id`. A ticket is unblocked when every blocker is closed.
- **Count open blockers**: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by`. `gh issue view --json blockedBy` lists closed blockers too.
- **Close with a reason**: post it with `gh issue comment` first, then `gh issue close`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits 0.

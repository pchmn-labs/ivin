# github

The built-in plugin that knows GitHub. Its server half (`src/server.ts`) finds each session's pull requests and writes them as `pr` annotations in namespace `github`; the `work-items` plugin shows them. Its UI half is the settings section where each project picks its `gh` account, the composer's `#` completion, and the chip that `#45` or an issue or pull request URL becomes in the transcript.

## Where a session's PRs come from

- **Branch PR**: on a session's creation and when its branch changes (the last looked-up branch per session is in `storage` as `branch:<sessionId>`), `gh repo view` then `gh pr list --head <branch>`; the main branch and a null branch have none, and a fork's PR is left out (`rules/branch-pr.ts`). Relation `branch`.
- **Created PRs**: `transcript.onEvent` remembers a `tool_call` that holds `gh pr create` or whose tool name ends with `create_pull_request`, and on its non-error `tool_result` attaches every PR URL in the output (`rules/created-prs.ts`). Relation `created`.
- **Citations**: the `citation` annotations of namespace `ivin` become a `pr` or `issue` annotation with relation `referenced` and role `subject`, since they come from the session's first message (`gh api repos/<repo>/issues/<n>`; a `pull_request` field means a PR). Done ones are in `storage` as `citations:<sessionId>`; one stored before roles existed gets `role: subject` at the next sweep.
- **Issues of a PR**: each status poll reads `closingIssuesReferences` and the description (`gh pr view --json …,closingIssuesReferences,body`) into `closes` and `mentions` on the `pr` annotation (`rules/body-issues.ts`). The description's `#N` and issue links of the PR's repository are mentions, comments and code left out, at most ten numbers; each number goes through the same cached `gh api` lookup as `github.reference`, since it can be a PR. An issue the PR closes (`closes`) is not also a mention. A failed lookup keeps the mentions of the last poll.
- **Links from elsewhere**: the sweep poll lists every `pr` annotation of every namespace (`ivin link` writes in `cli`) and polls their status.

## The composer's `#`

The UI half adds a completion with `ctx.completions.add` (`src/hooks/use-reference-completion.tsx`): typing `#` at the start of the draft or after a space opens the completion sheet on the project's issues and pull requests. The `github.references` command (`{ sessionId, repositoryFolder }`) runs four `gh` lists on the repository of `gh repo view`: open issues, closed issues, open pull requests, and closed pull requests (which holds the merged ones), at most 100 each, newest first, kept 2 minutes per repository. `gh` runs in `repositoryFolder`, the folder the composer gives its completions: on a workspace before the first message, the working folder is the `.code-workspace` file, so it is the project folder the user picked; when the session works across every project folder, it is null and the sheet only says so. Each list reads the labels with their colours. A repository whose issues are turned off lists only its pull requests. A folder with no GitHub repository opens no sheet.

Once the list shows, the `github.referenceStatuses` command (same arguments) reads the open pull requests' checks, review and mergeability, as the status poll does, kept 2 minutes per repository. It asks `gh api graphql` for each number by name, 25 numbers per query, the queries at once (`rules/reference-statuses.ts`): GitHub answers 502 to one query for the checks and mergeability of 100 pull requests, as it takes over 10 s. A failed query leaves its pull requests without pills.

The sheet's head holds the Open, Closed and Merged toggles, Open alone at first; the choice holds for every composer until the app quits. Each toggle counts what matches the letters typed, with a `+` when a list reached its limit (`rules/references.ts`). Digits match the start of the number; each other word matches the title or a label. A row shows the state's status tile, `#<number>`, the title and how long ago it changed; under them, an open pull request's pills from `prStatusPills`, as the session card shows them (`rules/reference-pills.ts`), then the labels in GitHub's colours, a matched label first (`referenceLabels`). Picking a row puts `#<number> `.

## References in the transcript

`#<number>` in a user's message or an agent's answer (`ISSUE_REFERENCE`, `rules/issue-reference.ts`), and an issue or pull request URL with nothing after its number but sentence punctuation (`ISSUE_URL`), go through the `textReferences` contribution to `ui/issue-reference-chip.tsx`. It asks the `github.reference` command (`{ sessionId, number }`, or `{ sessionId, url }` with an issue's or a pull request's URL, which reads that URL's repository), which runs `gh api repos/<repo>/issues/<number>` on the session's repository and answers the issue or pull request (kind, state, title, start of the body, author, last update, labels, and `otherRepository`, true when a URL's repository is not the session's), or null for a number the repository does not have or a folder with no GitHub repository. The server keeps each answer 5 minutes per repository and number, null ones too, and runs four lookups at a time; a failed `gh` is not kept. The chip's label is `Issue #45` or `PR #45`, or `owner/repo#45` for another repository. The UI keeps each answer 5 minutes per session and number or URL, and asks again a minute after a failure. Until an answer arrives, and for null, the text stays as it is, and a URL that was a link stays that link.

## Issue status

Each `issue` annotation of a GitHub URL, whichever namespace wrote it, gets its title, state (`open`, `completed`, `not_planned`) and last change written to the plugin's own `issue` annotation for that URL, with `gh api repos/<repo>/issues/<n>`. The sweep reads one every 10 minutes; `github.refresh` reads each not read in the last 5 s (window focus, card opening). A closed issue is never read again.

## Poll keys

- `github:sweep`, every 60 s: branch lookups that did not finish, citations, and starting a status poll for each GitHub PR not merged or closed.
- `github:pr:<url>`, one per PR whatever the number of sessions holding it: ticks every 15 s and runs `gh pr view` when a fetch is due: every 3 min, every 30 s while checks are pending and for 5 min after a `git push` the agent ran in a session holding the PR (the first fetch 10 s after the push), and at the first tick after the window was hidden. The `github.refresh` command (`{ sessionId }` for one session's PRs, none for all) fetches at once each PR not fetched in the last 5 s; the UI half runs it when the window takes the focus and when a session's card opens. It stops once the PR is merged or closed, and when no session holds the URL any more (the user removed it from the card); the sweep does not restart a merged or closed one.

A failed check stores a plain message in `error` next to the last known fields (`rules/gh-failure.ts`); the next success removes it.

## Commands and accounts

`github.accounts`, `github.projectAccount`, `github.setProjectAccount`, `github.references` and `github.referenceStatuses`, run from the UI half with `useRunServerCommand`. A project's account is kept in the plugin's storage under the project's path; one set earlier in the repo's local git config `ivin.githubUser` is still read. With one set, every `gh` call for the project's sessions runs with `GH_TOKEN` from `gh auth token --user <login>` (cached 5 minutes), and `harness.beforeSpawn` gives the agent the same `GH_TOKEN`.

## Tests

`src/server.test.ts` drives the server half through the fake `ctx` of `src/test-ctx.ts` (scripted `gh`/`git` output by command prefix, a poll registry that `tick` runs, in-memory annotations and storage). `src/rules/fixtures/` holds real `gh` 2.98.0 output (`auth-status`, `repo-view`, `pr-view-merged`, `pr-list`); `gh auth status` prints on stdout in that version and on stderr in older ones, and the parser reads both.

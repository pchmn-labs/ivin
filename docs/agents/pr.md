# Pull requests

One PR per ticket, against `main`, titled as a conventional commit (squash merges take the title), with a body following `.github/pull_request_template.md`. Run the `code-review` skill on the branch before opening it, and fix each finding or say in the PR why it stays.

Just before opening it, bring the branch up to date with `main`, and check it again if that changed anything.

## End-to-end tests

The packaged app's end-to-end tests run on a pull request only with the `e2e:linux` or `e2e:macos` label: add it when the change can break what only the packaged app shows, or behaves differently on macOS.

## Review bots

The review bots run only when asked. Once a PR is ready, ask for one review when it touches concurrency, permissions or input from outside, stored data, or the plugin API: comment `@coderabbitai review`, with nothing else in the comment (about 15 minutes). Comment `@macroscope-app review` instead (about 2 minutes, paid) only when the user is in a hurry or CodeRabbit does not answer or has reached its limit. Fix what breaks the ticket's behaviour, answer the rest in its thread and resolve it, and open a ticket for a real problem outside the ticket. Push the fixes together, and ask for one more review only if they changed more than the lines a finding pointed at.

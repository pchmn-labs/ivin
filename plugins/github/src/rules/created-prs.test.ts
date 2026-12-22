import { expect, test } from "vitest"
import { createdPrUrls, createsPullRequest, pushesBranch } from "./created-prs.ts"

test("a shell command that creates a PR is found anywhere in the input's strings", () => {
  expect(createsPullRequest("Bash", { command: 'gh pr create --title "x" --body "y"' })).toBe(true)
  expect(
    createsPullRequest("shell", { argv: ["bash", "-lc", "git push && gh pr create --fill"] }),
  ).toBe(true)
  expect(createsPullRequest("x", { nested: { command: "cd /a; gh pr create" } })).toBe(true)
})

test("an MCP tool is recognised by its name's suffix only", () => {
  expect(createsPullRequest("mcp__github__create_pull_request", {})).toBe(true)
  expect(createsPullRequest("mcp__github__get_pull_request", {})).toBe(false)
})

test("reading a PR is not creating one", () => {
  expect(createsPullRequest("Bash", { command: "gh pr view 12 --json state" })).toBe(false)
  expect(createsPullRequest("Bash", { command: "gh pr list --head x" })).toBe(false)
  expect(createsPullRequest("Bash", { command: "echo gh-pr-create" })).toBe(false)
  expect(createsPullRequest("Bash", null)).toBe(false)
})

test("gh pr create counts where a command runs: after a heredoc, in $( ), after an assignment", () => {
  const afterHeredoc =
    "cat > body.md <<'EOF'\nSummary\nEOF\ngit push -u origin HEAD; gh pr create --body-file body.md"
  const bodyInHeredoc = `gh pr create --title "x" --body "$(cat <<'EOF'\nSummary\nEOF\n)"`
  expect(createsPullRequest("Bash", { command: afterHeredoc })).toBe(true)
  expect(createsPullRequest("Bash", { command: bodyInHeredoc })).toBe(true)
  expect(createsPullRequest("Bash", { command: 'url=$(gh pr create --fill) && echo "$url"' })).toBe(
    true,
  )
  expect(createsPullRequest("Bash", { command: "GH_TOKEN=x gh pr create --fill" })).toBe(true)
})

test("gh pr create counts after shell keywords, command prefixes and inside bash -c", () => {
  for (const command of [
    "if ! gh pr view >/dev/null 2>&1; then gh pr create --fill; fi",
    "{ gh pr create --fill; }",
    "env GH_REPO=o/r gh pr create --fill",
    "timeout 60 gh pr create --fill",
    "bash -lc 'git push && gh pr create --fill'",
    'git commit -m "fix: don\'t crash" && gh pr create --title "fix: don\'t crash" --fill',
    "x=$((1<<3))\ngh pr create --fill",
  ]) {
    expect(createsPullRequest("Bash", { command })).toBe(true)
  }
})

test("gh pr create written as data is not a creation: in a heredoc, a quoted string, a search", () => {
  const editInHeredoc = "python3 - <<'EOF'\ns = s.replace('a', 'gh pr create')\nEOF"
  expect(createsPullRequest("Bash", { command: editInHeredoc })).toBe(false)
  expect(
    createsPullRequest("Bash", { command: "claude -p 'Run this: gh pr create --title t'" }),
  ).toBe(false)
  expect(createsPullRequest("Bash", { command: "grep -n 'gh pr create' log.txt" })).toBe(false)
  expect(createsPullRequest("Bash", { command: 'grep -c "gh pr create" log.txt' })).toBe(false)
})

test("the created PR is the URL that ends a line, not one quoted in other output", () => {
  expect(createdPrUrls("Bash", "Created https://github.com/o/r/pull/6\r\n")).toEqual([
    "https://github.com/o/r/pull/6",
  ])
  const output = [
    "remote:      https://github.com/o/r/pull/new/feature",
    'expect(createdPrUrls("https://github.com/o/r/pull/4"))',
    "https://github.com/o/r/pull/5",
  ].join("\n")
  expect(createdPrUrls("Bash", output)).toEqual(["https://github.com/o/r/pull/5"])
})

test("the MCP tool's PR is found inside its JSON", () => {
  const output = JSON.stringify({ html_url: "https://github.com/o/r/pull/5" })
  expect(createdPrUrls("mcp__github__create_pull_request", output)).toEqual([
    "https://github.com/o/r/pull/5",
  ])
})

test("a git push counts as a push, wherever it sits in the command", () => {
  expect(pushesBranch({ command: "git push" })).toBe(true)
  expect(pushesBranch({ command: "git add . && git commit -m x && git push -u origin HEAD" })).toBe(
    true,
  )
  expect(pushesBranch({ command: "git -C ../app push --force-with-lease" })).toBe(true)
  expect(pushesBranch({ command: 'git commit -m "push the fix"' })).toBe(false)
  expect(pushesBranch({ command: "git log --oneline" })).toBe(false)
})

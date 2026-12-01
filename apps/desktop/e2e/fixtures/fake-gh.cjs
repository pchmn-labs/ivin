#!/usr/bin/env node
// Answers the gh calls of the github plugin with one open pull request that is ready to merge, and issue #45.
const args = process.argv.slice(2)
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)

if (args[0] === "pr" && args[1] === "view") {
  print({
    state: "OPEN",
    isDraft: false,
    title: "Add the widget",
    statusCheckRollup: [
      { __typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "SUCCESS" },
    ],
    reviewDecision: "APPROVED",
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    updatedAt: new Date().toISOString(),
  })
} else if (args[0] === "pr" && args[1] === "list") {
  print([])
} else if (args[0] === "repo" && args[1] === "view") {
  print({
    owner: { login: "acme" },
    defaultBranchRef: { name: "main" },
    nameWithOwner: "acme/widgets",
  })
} else if (args[0] === "api" && (args[1] ?? "").endsWith("/issues/45")) {
  print({
    number: 45,
    title: "The order list crashes on an empty page",
    html_url: "https://github.com/acme/widgets/issues/45",
    state: "open",
    body: "Opening **Orders** on a fresh account shows a blank screen.\n\n- Sign up\n- Open Orders",
    user: { login: "octo" },
    updated_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    labels: [{ name: "bug" }, { name: "needs-triage" }],
  })
} else if (args[0] === "api") {
  process.stderr.write("gh: Not Found (HTTP 404)\n")
  process.exit(1)
} else if (args[0] === "auth" && args[1] === "status") {
  process.stdout.write(
    "github.com\n  ✓ Logged in to github.com account octo (keyring)\n  - Active account: true\n",
  )
} else if (args[0] === "auth" && args[1] === "token") {
  process.stdout.write("gho_fake\n")
} else {
  print({})
}

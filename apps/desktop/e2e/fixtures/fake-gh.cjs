#!/usr/bin/env node
// Answers the gh calls of the github plugin with one open pull request that is ready to merge.
const args = process.argv.slice(2)
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)

const pullRequest = {
  state: "OPEN",
  isDraft: false,
  title: "Add the widget",
  reviewDecision: "APPROVED",
  mergeable: "MERGEABLE",
  mergeStateStatus: "CLEAN",
  updatedAt: new Date().toISOString(),
}
const checkRun = {
  __typename: "CheckRun",
  name: "test",
  status: "COMPLETED",
  conclusion: "SUCCESS",
}
const query = args.find((arg) => arg.startsWith("query=")) ?? ""
const aliases = [...query.matchAll(/(p\d+): repository\(/g)].map((match) => match[1])

if (args[0] === "pr" && args[1] === "view") {
  print({ ...pullRequest, statusCheckRollup: [checkRun] })
} else if (args[0] === "api" && args.includes("graphql") && aliases.length > 0) {
  const pr = {
    ...pullRequest,
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [checkRun] } } } }] },
  }
  const data = Object.fromEntries(aliases.map((alias) => [alias, { pullRequest: pr }]))
  process.stdout.write(`HTTP/2.0 200 OK\r\nX-Ratelimit-Remaining: 4999\r\n\r\n`)
  print({ data })
} else if (args[0] === "pr" && args[1] === "list") {
  print([])
} else if (args[0] === "repo" && args[1] === "view") {
  print({
    owner: { login: "acme" },
    defaultBranchRef: { name: "main" },
    nameWithOwner: "acme/widgets",
  })
} else if (args[0] === "auth" && args[1] === "status") {
  process.stdout.write(
    "github.com\n  ✓ Logged in to github.com account octo (keyring)\n  - Active account: true\n",
  )
} else if (args[0] === "auth" && args[1] === "token") {
  process.stdout.write("gho_fake\n")
} else {
  print({})
}

#!/usr/bin/env node
// Lists issues and pull requests for the composer's `#`; any other call fails as on a folder with no GitHub remote.
const args = process.argv.slice(2)
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)
const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString()
const state = args[args.indexOf("--state") + 1]

const issues = {
  open: [
    {
      number: 52,
      title: "Show the order's total in the customer's currency",
      state: "OPEN",
      updatedAt: ago(1),
    },
    {
      number: 49,
      title: "The order list crashes on an empty page",
      state: "OPEN",
      updatedAt: ago(3),
    },
    { number: 41, title: "Export a month of orders as CSV", state: "OPEN", updatedAt: ago(30) },
  ],
  closed: [
    {
      number: 38,
      title: "Round totals to the cent",
      state: "CLOSED",
      stateReason: "COMPLETED",
      updatedAt: ago(50),
    },
    {
      number: 33,
      title: "Keep prices as floats",
      state: "CLOSED",
      stateReason: "NOT_PLANNED",
      updatedAt: ago(90),
    },
  ],
}
const prs = {
  open: [
    {
      number: 53,
      title: "Fix the order list on an empty page",
      state: "OPEN",
      updatedAt: ago(0.5),
    },
  ],
  closed: [
    { number: 47, title: "Count prices in cents", state: "MERGED", updatedAt: ago(20) },
    { number: 44, title: "Try a decimal library for totals", state: "CLOSED", updatedAt: ago(70) },
  ],
}

if (args[0] === "repo" && args[1] === "view") {
  print({
    owner: { login: "acme" },
    defaultBranchRef: { name: "main" },
    nameWithOwner: "acme/shop",
  })
} else if (args[0] === "issue" && args[1] === "list") {
  print(issues[state] ?? [])
} else if (args[0] === "pr" && args[1] === "list" && args.includes("--limit")) {
  print(prs[state] ?? [])
} else if (args[0] === "pr" && args[1] === "list") {
  print([])
} else {
  process.stderr.write(
    "none of the git remotes configured for this repository point to a known GitHub host\n",
  )
  process.exit(1)
}

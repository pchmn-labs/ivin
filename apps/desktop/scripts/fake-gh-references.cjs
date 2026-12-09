#!/usr/bin/env node
// Lists issues and pull requests for the composer's `#` (acme/web, a workspace's second folder, numbered lower), reads issue #49, acme/checkout-kit#12 and pull requests for the transcript's chips and the session card; any other call fails as on a folder with no GitHub remote.
const args = process.argv.slice(2)
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)
const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString()
const state = args[args.indexOf("--state") + 1]
const repo = args.includes("--repo") ? args[args.indexOf("--repo") + 1] : ""
const listed = (items) =>
  repo === "acme/web" ? items.map((item) => ({ ...item, number: item.number - 30 })) : items

const issues = {
  open: [
    {
      number: 52,
      title: "Show the order's total in the customer's currency",
      state: "OPEN",
      updatedAt: ago(1),
      labels: [
        { name: "enhancement", color: "a2eeef" },
        { name: "area: checkout", color: "1d76db" },
        { name: "good first issue", color: "7057ff" },
      ],
    },
    {
      number: 49,
      title: "The order list crashes on an empty page",
      state: "OPEN",
      updatedAt: ago(3),
      labels: [
        { name: "bug", color: "d73a4a" },
        { name: "needs-triage", color: "fbca04" },
      ],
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
      isDraft: false,
      updatedAt: ago(0.5),
      labels: [{ name: "bug", color: "d73a4a" }],
      statusCheckRollup: [
        { __typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "SUCCESS" },
        { __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS" },
        { __typename: "CheckRun", name: "e2e", status: "IN_PROGRESS", conclusion: "" },
      ],
      reviewDecision: "REVIEW_REQUIRED",
      mergeable: "MERGEABLE",
      mergeStateStatus: "BLOCKED",
    },
    {
      number: 51,
      title: "Try a decimal library for totals",
      state: "OPEN",
      isDraft: true,
      updatedAt: ago(8),
      labels: [{ name: "dependencies", color: "0366d6" }],
      statusCheckRollup: [
        { __typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "FAILURE" },
        { __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS" },
      ],
      reviewDecision: "",
      mergeable: "MERGEABLE",
      mergeStateStatus: "DRAFT",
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
    nameWithOwner: `acme/${["api", "web"].includes(require("node:path").basename(process.cwd())) ? require("node:path").basename(process.cwd()) : "shop"}`,
  })
} else if (args[0] === "api" && (args[1] ?? "").endsWith("/issues/49")) {
  print({
    number: 49,
    title: "The order list crashes on an empty page",
    html_url: "https://github.com/acme/shop/issues/49",
    state: "open",
    body: "Opening **Orders** on a fresh account shows a blank screen.\n\n- Sign up\n- Open Orders",
    user: { login: "octo" },
    updated_at: ago(3),
    labels: [{ name: "bug" }, { name: "needs-triage" }],
  })
} else if (args[0] === "api" && args[1] === "repos/acme/checkout-kit/issues/12") {
  print({
    number: 12,
    title: "Render an empty state when a list has no rows",
    html_url: "https://github.com/acme/checkout-kit/pull/12",
    state: "closed",
    pull_request: { merged_at: ago(40) },
    body: "Lists show a short message and the next step instead of a blank area.",
    user: { login: "octo" },
    updated_at: ago(40),
    labels: [],
  })
} else if (args[0] === "pr" && args[1] === "view") {
  print({
    state: "OPEN",
    isDraft: false,
    title: "Count the files",
    statusCheckRollup: [
      { __typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "SUCCESS" },
    ],
    reviewDecision: "APPROVED",
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    updatedAt: ago(1),
  })
} else if (args[0] === "issue" && args[1] === "list") {
  print(listed(issues[state] ?? []))
} else if (args[0] === "pr" && args[1] === "list" && args.includes("--limit")) {
  print(listed(prs[state] ?? []))
} else if (args[0] === "pr" && args[1] === "list") {
  print([])
} else {
  process.stderr.write(
    "none of the git remotes configured for this repository point to a known GitHub host\n",
  )
  process.exit(1)
}

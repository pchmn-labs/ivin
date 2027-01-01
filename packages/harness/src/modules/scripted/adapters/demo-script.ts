import type { AgentCommand } from "@ivin/contracts/session"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import { scriptedRead, type ScriptedElement } from "./scripted-provider.ts"

export const demoAnswer = "The scripted answer: this project has 3 files and every test passes."

export const demoUsage = {
  inputTokens: 1200,
  outputTokens: 340,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 0.0123,
  contextSize: 200_000,
  model: "claude-sonnet-5-5",
}

export const demoContextTokens = 84_000

export const demoTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "delta", kind: "assistant_text", text: "Let me look at " },
  { type: "delta", kind: "assistant_text", text: "the project first." },
  { type: "assistant_text", text: "Let me look at the project first.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-tool-1",
    name: "list_files",
    input: { path: "." },
    raw: null,
  },
  {
    type: "tool_result",
    toolCallId: "demo-tool-1",
    output: "package.json\nREADME.md\nsrc/index.ts",
    isError: false,
    raw: null,
  },
  { type: "delta", kind: "assistant_text", text: "The scripted answer: this project has 3 files" },
  { type: "delta", kind: "assistant_text", text: " and every test passes." },
  { type: "assistant_text", text: demoAnswer, raw: null },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

export const demoScript: readonly (readonly HarnessOutput[])[] = [demoTurn]

const call = (id: string, name: string, input: unknown, output: string, isError = false) =>
  [
    { type: "tool_call", toolCallId: id, name, input, raw: null },
    { type: "tool_result", toolCallId: id, output, isError, raw: null },
  ] as const

const demoFixAnswer = [
  "Fixed. `OrderList` mapped over `orders` before the first page arrived, so an empty page crashed it, as #49 reported.",
  "",
  "- The list now starts from an empty array.",
  "- A test covers the empty page.",
  "",
  "| # | File | What changed | Why |",
  "|---|---|---|---|",
  "| 1 | `list.tsx` | `orders` defaults to an empty array | The first render happens before the page arrives, with no orders yet |",
  "| 2 | `list.test.ts` | A test renders an empty page | The crash only showed on a fresh account, where the first page is empty |",
  "",
  "```ts",
  "export function OrderList({ orders = [] }: { orders?: Order[] }) {",
  "  return orders.map((order) => <OrderRow key={order.id} order={order} />)",
  "}",
  "```",
  "",
  "`pnpm test src/orders` passes. A fresh account now opens on the empty list:",
  "",
  // The shot script writes this capture before it sends the message.
  "![The order list on a fresh account](/tmp/ivin-shot/empty-orders.png)",
].join("\n")

// Several steps of tool calls, one failing, then a Markdown answer.
export const demoWorkTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "I'll find where the order list reads its page.", raw: null },
  ...call("demo-work-1", "Grep", { pattern: "OrderList" }, "src/orders/list.tsx:18"),
  ...call(
    "demo-work-2",
    "Read",
    { file_path: "src/orders/list.tsx" },
    "export function OrderList…",
  ),
  ...call(
    "demo-work-3",
    "Bash",
    { command: "pnpm test src/orders/list.test.ts" },
    "TypeError: Cannot read properties of undefined (reading 'map')",
    true,
  ),
  {
    type: "assistant_text",
    text: "The list maps over `orders` before the first page arrives. I'm giving it an empty default.",
    raw: null,
  },
  ...call(
    "demo-work-4",
    "Edit",
    {
      file_path: "src/orders/list.tsx",
      old_string:
        "export function OrderList({ orders }: { orders?: Order[] }) {\n  return orders.map((order) => <OrderRow key={order.id} order={order} currency={order.currency} onOpen={() => openOrder(order.id)} />)\n}",
      new_string:
        "export function OrderList({ orders = [] }: { orders?: Order[] }) {\n  return orders.map((order) => <OrderRow key={order.id} order={order} currency={order.currency} onOpen={() => openOrder(order.id)} />)\n}",
    },
    "Updated src/orders/list.tsx",
  ),
  ...call(
    "demo-work-4b",
    "Write",
    {
      file_path: "src/orders/list.test.ts",
      content:
        'import { render } from "@testing-library/react"\nimport { OrderList } from "./list.tsx"\n\ntest("lists an empty page", () => {\n  expect(() => render(<OrderList />)).not.toThrow()\n})\n',
    },
    "File created successfully at: src/orders/list.test.ts",
  ),
  ...call(
    "demo-work-6",
    "Edit",
    {
      file_path: "/Users/dev/api/src/orders/page.ts",
      old_string: "  return { orders: rows }",
      new_string: "  return { orders: rows ?? [] }",
    },
    "Updated /Users/dev/api/src/orders/page.ts",
  ),
  ...call("demo-work-5", "Bash", { command: "pnpm test src/orders" }, "7 passed"),
  { type: "assistant_text", text: demoFixAnswer, raw: null },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

export const demoApprovalTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "I need to run the tests to check.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-tool-2",
    name: "Bash",
    input: { command: "pnpm test" },
    raw: null,
  },
  {
    type: "approval_request",
    requestId: "demo-approval-1",
    toolCallId: "demo-tool-2",
    name: "Bash",
    input: { command: "pnpm test" },
    raw: null,
  },
  {
    type: "tool_result",
    toolCallId: "demo-tool-2",
    output: "3 files, all passed",
    isError: false,
    raw: null,
  },
  { type: "assistant_text", text: "The tests pass.", raw: null },
  { type: "status", status: "idle", raw: null },
]

export const demoPrUrl = "https://github.com/acme/widgets/pull/7"

// A turn whose agent opens a pull request with gh, for the PR status end-to-end test.
export const demoPrScript: readonly (readonly HarnessOutput[])[] = [
  [
    { type: "status", status: "running", raw: null },
    ...call(
      "demo-pr-1",
      "Bash",
      { command: 'gh pr create --title "Add the widget" --body "Adds the widget."' },
      `Creating pull request for ivin/widget into main in acme/widgets\n\n${demoPrUrl}\n`,
    ),
    { type: "assistant_text", text: `Opened ${demoPrUrl}.`, raw: null },
    { type: "status", status: "idle", raw: null },
  ],
]

export const demoApprovalScript: readonly (readonly HarnessOutput[])[] = [
  demoTurn,
  demoApprovalTurn,
]

const demoQuestions = [
  {
    question: "Which test runner should the new tests use?",
    header: "Runner",
    options: [
      { label: "Vitest", description: "Already set up in the workspace." },
      { label: "Node's test runner", description: "No dependency, fewer features." },
      {
        label:
          "Vitest for the order totals now, then move the older suites that still run on Node's test runner to it in a second pull request",
        description: "One runner in the end, over two reviews.",
      },
    ],
    multiSelect: false,
  },
  {
    question: "Which folders should the tests cover?",
    header: "Folders",
    options: [
      { label: "src/orders", description: "Order intake and pricing." },
      { label: "src/billing", description: "Invoices and refunds." },
      { label: "src/shipping", description: "Labels and tracking." },
    ],
    multiSelect: true,
  },
]

export const demoQuestionTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "A couple of questions before I write the tests.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-tool-question",
    name: "AskUserQuestion",
    input: { questions: demoQuestions },
    raw: null,
  },
  {
    type: "question_request",
    requestId: "demo-question-1",
    toolCallId: "demo-tool-question",
    questions: demoQuestions,
    raw: null,
  },
  {
    type: "tool_result",
    toolCallId: "demo-tool-question",
    output: "The user answered.",
    isError: false,
    raw: null,
  },
  { type: "assistant_text", text: "Thanks, I'll write them that way.", raw: null },
  { type: "status", status: "idle", raw: null },
]

export const demoQuestionScript: readonly (readonly HarnessOutput[])[] = [
  demoTurn,
  demoQuestionTurn,
]

// Streams its answer around an approval, for the sent message's place while the sheet opens and closes.
const demoTypecheckTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "delta", kind: "assistant_text", text: "I'll run the type checker " },
  { type: "delta", kind: "assistant_text", text: "over the orders folder." },
  { type: "assistant_text", text: "I'll run the type checker over the orders folder.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-typecheck",
    name: "Bash",
    input: { command: "pnpm tsc --noEmit -p src/orders" },
    raw: null,
  },
  {
    type: "approval_request",
    requestId: "demo-approval-typecheck",
    toolCallId: "demo-typecheck",
    name: "Bash",
    input: { command: "pnpm tsc --noEmit -p src/orders" },
    raw: null,
  },
  {
    type: "tool_result",
    toolCallId: "demo-typecheck",
    output: "No errors",
    isError: false,
    raw: null,
  },
  { type: "delta", kind: "assistant_text", text: "The orders folder " },
  { type: "delta", kind: "assistant_text", text: "type checks with no error." },
  { type: "assistant_text", text: "The orders folder type checks with no error.", raw: null },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

// Reads the message sent while it waits on the approval, then waits on a second one.
const demoSteerTurn: readonly ScriptedElement[] = [
  ...demoApprovalTurn.slice(0, demoApprovalTurn.findIndex((o) => o.type === "tool_result") + 1),
  scriptedRead,
  { type: "assistant_text", text: "Understood, I'll leave the e2e tests out of it.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-tool-3",
    name: "Bash",
    input: { command: "pnpm test src/orders" },
    raw: null,
  },
  {
    type: "approval_request",
    requestId: "demo-approval-2",
    toolCallId: "demo-tool-3",
    name: "Bash",
    input: { command: "pnpm test src/orders" },
    raw: null,
  },
]

const routes = Array.from({ length: 56 }, (_, i) => `/orders/${i + 1}`)

// Starts the dev server in the background, then makes more calls than a transcript page holds.
const demoBackgroundTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "I'll start the dev server, then check each route.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-dev-server",
    name: "Bash",
    input: { command: "pnpm dev", run_in_background: true },
    raw: null,
  },
  {
    type: "task_started",
    taskId: "demo-task-dev",
    toolCallId: "demo-dev-server",
    kind: "command",
    description: "Dev server",
    raw: null,
  },
  {
    type: "tool_result",
    toolCallId: "demo-dev-server",
    output: "Started in the background.",
    isError: false,
    raw: null,
  },
  ...routes.flatMap((route, i) =>
    call(`demo-route-${i}`, "Bash", { command: `curl -s localhost:5173${route}` }, "200 OK"),
  ),
  {
    type: "assistant_text",
    text: "Every order route answers 200. The dev server keeps running in the background.",
    raw: null,
  },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

const reviewPrompt =
  "Review the diff of the branch for conformance to the repo's documented coding standards.\n\nRead AGENTS.md and docs/conventions/ first. Report each hard violation with its file and line, and leave style nits out.\n\nDo not edit anything."

const demoSubagentTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "I'll have a subagent review the branch.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-review",
    name: "Agent",
    input: { description: "Standards review of branch", prompt: reviewPrompt },
    raw: null,
  },
  {
    type: "task_started",
    taskId: "demo-task-review",
    toolCallId: "demo-review",
    kind: "agent",
    description: "Standards review of branch",
    prompt: reviewPrompt,
    raw: null,
  },
  {
    type: "tool_result",
    toolCallId: "demo-review",
    output: "Started in the background.",
    isError: false,
    raw: null,
  },
  {
    type: "assistant_text",
    text: "Reading the conventions.",
    parentToolCallId: "demo-review",
    raw: null,
  },
  ...["AGENTS.md", "docs/conventions/README.md"].flatMap(
    (file, i) =>
      [
        {
          type: "tool_call",
          toolCallId: `demo-review-read-${i}`,
          name: "Read",
          input: { file_path: file },
          parentToolCallId: "demo-review",
          raw: null,
        },
        {
          type: "tool_result",
          toolCallId: `demo-review-read-${i}`,
          output: "…",
          isError: false,
          parentToolCallId: "demo-review",
          raw: null,
        },
      ] as const,
  ),
  {
    type: "assistant_text",
    text: "I reviewed the branch without editing anything.\n\n**Hard violations**\n1. `DESIGN.md`: the component table has no row for Chips.\n2. `plugins/changes/src/rules/repository-filter.ts`: a comment restates the code below it.",
    parentToolCallId: "demo-review",
    raw: null,
  },
  { type: "assistant_text", text: "The review is done: two violations to fix.", raw: null },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

// Stops on a thinking item, so the turn stays on its streaming row.
const demoThinkingTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-thinking-read",
    name: "Read",
    input: { file_path: "src/orders/list.tsx" },
    raw: null,
  },
  {
    type: "tool_result",
    toolCallId: "demo-thinking-read",
    output: "export function OrderList() {}",
    isError: false,
    raw: null,
  },
  {
    type: "thinking",
    headsStep: true,
    text: "Reviewing the order list. The empty page crashes because the list reads the first row before it checks the count, so the fix belongs in the component and the tests need a case with no rows at all.",
    raw: null,
  },
]

// Thoughts that do not head a step, as Claude sends them: rows among the calls.
const demoThoughtRowsTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  {
    type: "thinking",
    text: "The user wants the empty order list fixed. I should find where the list reads its first page before changing anything.",
    raw: null,
  },
  { type: "assistant_text", text: "I'll find where the order list reads its page.", raw: null },
  ...call("demo-rows-grep", "Grep", { pattern: "OrderList" }, "src/orders/list.tsx"),
  {
    type: "thinking",
    text: "The list maps over `orders` before the first page arrives. A default empty array fixes the crash, and a test should render an empty page.",
    raw: null,
  },
  ...call(
    "demo-rows-read",
    "Read",
    { file_path: "src/orders/list.tsx" },
    "export function OrderList() {}",
  ),
  { type: "assistant_text", text: "The list now starts from an empty array.", raw: null },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

// Ended thoughts that head their step, as OpenCode sends them, beside a sentence's step.
const demoThoughtHeadingsTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  {
    type: "thinking",
    headsStep: true,
    text: "**Finding the order list**\n\nThe crash comes from the list, so I look for where it reads its page.",
    raw: null,
  },
  ...call("demo-headings-grep", "Grep", { pattern: "OrderList" }, "src/orders/list.tsx"),
  { type: "assistant_text", text: "I'll read the list before changing it.", raw: null },
  ...call(
    "demo-headings-read",
    "Read",
    { file_path: "src/orders/list.tsx" },
    "export function OrderList() {}",
  ),
  {
    type: "thinking",
    headsStep: true,
    text: "**Planning the fix**\n\nA default empty array fixes the crash.",
    raw: null,
  },
  ...call("demo-headings-edit", "Edit", { file_path: "src/orders/list.tsx" }, "ok"),
  { type: "assistant_text", text: "The list now starts from an empty array.", raw: null },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

const demoTodos = (id: string, done: number) =>
  call(
    id,
    "TodoWrite",
    {
      todos: [
        "Find where the order list reads its first page",
        "Give the list an empty default",
        "Add a test that renders an empty page",
        "Run the type checker",
        "Update the changelog",
      ].map((content, index) => ({
        content,
        status: index < done ? "completed" : index === done ? "in_progress" : "pending",
      })),
    },
    "ok",
  )

const demoTodoWork: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "I'll reproduce the crash first.", raw: null },
  ...call("demo-todo-bash", "Bash", { command: "pnpm dev --seed empty" }, "TypeError"),
  ...demoTodos("demo-todo-1", 0),
  { type: "assistant_text", text: "I'll look for what reads the first page.", raw: null },
  ...call("demo-todo-grep", "Grep", { pattern: "OrderList" }, "src/orders/list.tsx"),
  ...call("demo-todo-read", "Read", { file_path: "src/orders/list.tsx" }, "export function…"),
  { type: "assistant_text", text: "An empty default is enough.", raw: null },
  ...demoTodos("demo-todo-2", 1),
  ...call("demo-todo-edit", "Edit", { file_path: "src/orders/list.tsx" }, "ok"),
  { type: "assistant_text", text: "The test renders the list with no order.", raw: null },
  ...demoTodos("demo-todo-3", 2),
  ...call("demo-todo-write", "Edit", { file_path: "src/orders/list.test.ts" }, "ok"),
]

// Never ends, for the list as the agent works.
const demoTodoRunningTurn: readonly HarnessOutput[] = [
  ...demoTodoWork,
  { type: "assistant_text", text: "Now I'll run the tests of the module.", raw: null },
  {
    type: "tool_call",
    toolCallId: "demo-todo-test",
    name: "Bash",
    input: { command: "pnpm test src/orders" },
    raw: null,
  },
]

const demoTodoLeftTurn: readonly HarnessOutput[] = [
  ...demoTodoWork,
  ...demoTodos("demo-todo-4", 3),
  {
    type: "assistant_text",
    text: "The list no longer crashes on an empty page. I have not run the type checker or updated the changelog.",
    raw: null,
  },
  { type: "context", tokens: demoContextTokens, raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

// Antigravity's answer to /usage, as agy writes it.
const demoAntigravityUsageTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  {
    type: "assistant_text",
    text: [
      "### Session",
      "- Context: 184320 / 1048576 tokens (18%)",
      "- Total tokens: 412870",
      "",
      "### Quota",
      "- **Gemini Models**",
      "  - Weekly Limit Remaining: 82% (resets 2026-12-27 20:35 CET)",
      "  - Five Hour Limit Remaining: 29% (resets 2026-12-21 01:35 CET)",
      "- **Claude and GPT models**",
      "  - Weekly Limit Remaining: 100%",
      "  - Five Hour Limit Remaining: 100%",
    ].join("\n"),
    raw: null,
  },
  { type: "status", status: "idle", raw: null },
]

const scriptedAddress = { url: "https://github.com/acme/checkout-kit/issues/49" }

// Calls ivin's browser tools under the names of Claude Code, OpenCode and Antigravity.
const demoBrowserTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "I'll read the issue first.", raw: null },
  ...call("demo-page-1", "mcp__ivin__browser_new_page", scriptedAddress, "{}"),
  ...call("demo-page-2", "ivin_browser_snapshot", {}, "{}"),
  ...call("demo-page-3", "mcp__ivin__browser_click", { ref: "e12" }, "No element e12.", true),
  ...call(
    "demo-page-4",
    "call_mcp_tool",
    { ServerName: "ivin", ToolName: "browser_screenshot", Arguments: {} },
    "[Image]",
  ),
  ...call("demo-page-5", "Read", { file_path: "src/orders/list.tsx" }, "export {}"),
  ...call("demo-page-6", "mcp__tracker__list_tickets", { state: "open" }, "[]"),
  { type: "assistant_text", text: "Issue #49 reports a crash on an empty page.", raw: null },
  { type: "usage", ...demoUsage, raw: null },
  { type: "status", status: "idle", raw: null },
]

export const demoShotScript: readonly (readonly ScriptedElement[])[] = [
  demoTurn,
  demoWorkTurn,
  demoQuestionTurn,
  demoTypecheckTurn,
  demoSteerTurn,
  demoBackgroundTurn,
  demoSubagentTurn,
  demoThinkingTurn,
  demoThoughtRowsTurn,
  demoThoughtHeadingsTurn,
  demoTodoRunningTurn,
  demoTodoLeftTurn,
  demoAntigravityUsageTurn,
  demoBrowserTurn,
]

// The shot scenarios start each turn in a fresh session, by the message that asks for it.
const demoShotTurns: ReadonlyArray<readonly [RegExp, readonly ScriptedElement[]]> = [
  [/^(How many files are there|Document the order totals)/, demoTurn],
  [/^(The order list crashes|Fix the empty order page)/, demoWorkTurn],
  [/^Add tests for the order totals/, demoQuestionTurn],
  [/^Does the orders folder type check/, demoTypecheckTurn],
  [/^Run the tests/, demoSteerTurn],
  [/^Start the dev server/, demoBackgroundTurn],
  [/^Review the branch/, demoSubagentTurn],
  [/^Think about the empty order list/, demoThinkingTurn],
  [/^Think between the calls/, demoThoughtRowsTurn],
  [/^Think with titles/, demoThoughtHeadingsTurn],
  [/^Work through the to-dos/, demoTodoRunningTurn],
  [/^Leave two to-dos/, demoTodoLeftTurn],
  [/^Read the issue in the browser/, demoBrowserTurn],
  [/^\/usage\s*$/, demoAntigravityUsageTurn],
]

export const demoShotTurnFor = (text: string): number | undefined => {
  const turn = demoShotTurns.find(([pattern]) => pattern.test(text))?.[1]
  return turn === undefined ? undefined : demoShotScript.indexOf(turn)
}

const skill = (
  name: string,
  description: string,
  source: AgentCommand["source"],
  argumentHint: string | null = null,
): AgentCommand => ({ name, description, argumentHint, kind: "skill", source })

export const demoAgentCommands: readonly AgentCommand[] = [
  skill(
    "implement",
    "Implement a ticket end to end: branch, tests first, review, pull request.",
    "project",
    "<issue>",
  ),
  skill(
    "code-review",
    "Review the changes since a fixed point against the standards and the spec.",
    "project",
    "[<branch>]",
  ),
  skill("review-animations", "Review motion code against a high craft bar.", "user"),
  skill(
    "security-review",
    "Review the pending changes on the branch for security issues.",
    "built-in",
  ),
  {
    name: "review",
    description: "Review a pull request.",
    argumentHint: null,
    kind: "command",
    source: null,
  },
  {
    name: "usage",
    description: "Show plan usage limits.",
    argumentHint: null,
    kind: "command",
    source: null,
  },
  {
    name: "compact",
    description: "Free up context by summarizing the conversation so far.",
    argumentHint: "<instructions>",
    kind: "command",
    source: null,
  },
]

import type { FakeServer } from "../src/core/fake-server/types.ts"
import type { BackgroundTask } from "@ivin/contracts/session"
import { message, serverWith, type Listed, type Theme } from "./session.ts"

export interface Case {
  // Its value in the page's address.
  readonly id: string
  readonly label: string
  readonly server: (theme: Theme) => FakeServer
  // Selectors clicked in turn once the app shows, each as soon as it appears, such as to open a menu.
  readonly clicks?: ReadonlyArray<string>
  // Another plugin's card in the same band.
  readonly otherCard?: boolean
}

const LONG =
  "Fix the order list that crashes when the first page is empty and the customer has archived orders"

const talk = [
  message(
    "user",
    "The order list crashes when the first page is empty. Fix it, and have it reviewed.",
  ),
  message(
    "assistant",
    "`listOrders` read the first row before it checked the page. It now returns an empty page:\n\n```ts\nif (rows.length === 0) return { orders: [], next: null }\n```\n\nThe tests cover an empty first page and a customer with only archived orders. I asked other sessions to review the fix and to write the import test.",
  ),
  message("user", "Good. Tell me when they are done."),
  message("assistant", "I will. They each send me a message when they finish or are blocked."),
]

const parent: Listed = { id: "parent", title: "Fix the empty order list" }
const childOf = (id: string, title: string, rest: Partial<Listed> = {}): Listed => ({
  id,
  title,
  parentSessionId: "parent",
  ...rest,
})
const review = childOf("review", "Review the order list fix", {
  harness: "codex",
  status: "working",
})
const test = childOf("test", "Write the import test", {
  status: "waiting",
  waitingFor: "approval",
})
const docs = childOf("docs", "Update the API docs", { harness: "opencode", unseen: true })
const other: Listed = { id: "other", title: "Add a filter to the billing page" }

const task = (n: number, kind: BackgroundTask["kind"], description: string): BackgroundTask => ({
  taskId: `t${n}`,
  kind,
  description,
  itemId: "parent-i1",
  toolCallId: `call${n}`,
  at: Date.now() - n * 80_000,
})
const tasks = [
  task(1, "command", "pnpm test --watch"),
  task(2, "agent", "Look for other callers of listOrders"),
  task(3, "command", "pnpm dev"),
]
const inBackground = { status: "in_background", backgroundTasks: tasks } as const

const three = [other, parent, review, test, docs]

export const CASES: ReadonlyArray<Case> = [
  {
    id: "several",
    label: "Parent, 3 children",
    server: (theme) => serverWith(theme, "parent", three, talk),
  },
  {
    id: "one",
    label: "Parent, 1 child",
    server: (theme) => serverWith(theme, "parent", [other, parent, review], talk),
  },
  {
    id: "toggled",
    label: "6 children, fold switched",
    server: (theme) =>
      serverWith(
        theme,
        "parent",
        [
          ...three,
          childOf("search", "Index the orders for search", { status: "failed" }),
          childOf("mail", "Send the weekly orders email", { harness: "codex" }),
          childOf("export", "Export the orders as CSV", { status: "working" }),
        ],
        talk,
      ),
    clicks: ["[data-family-toggle]"],
  },
  {
    id: "child",
    label: "Child",
    server: (theme) => serverWith(theme, "review", [other, parent, review], talk),
  },
  {
    id: "archived",
    label: "Child, archived parent",
    server: (theme) =>
      serverWith(theme, "review", [other, { ...parent, archived: true }, review], talk),
  },
  {
    id: "both",
    label: "Child and parent",
    server: (theme) =>
      serverWith(
        theme,
        "review",
        [
          other,
          parent,
          { ...review, status: "idle" },
          childOf("deep", "Check the pagination tests", {
            parentSessionId: "review",
            status: "waiting",
            waitingFor: "question",
          }),
          childOf("deep2", "Check the archived orders", {
            parentSessionId: "review",
            status: "failed",
          }),
        ],
        talk,
      ),
  },
  {
    id: "many",
    label: "12 children, long titles",
    server: (theme) =>
      serverWith(
        theme,
        "parent",
        [
          { ...parent, title: LONG },
          ...Array.from({ length: 12 }, (_, i) =>
            childOf(`c${i}`, i % 3 === 0 ? `${LONG}, part ${i + 1}` : `Port screen ${i + 1}`, {
              harness: i % 2 === 0 ? "claude" : "codex",
              status: i === 7 ? "waiting" : i % 4 === 0 ? "working" : "idle",
              waitingFor: i === 7 ? "approval" : null,
            }),
          ),
        ],
        talk,
      ),
  },
  {
    id: "tasks",
    label: "3 children + 3 tasks",
    server: (theme) =>
      serverWith(
        theme,
        "parent",
        [other, { ...parent, ...inBackground }, review, test, docs],
        talk,
      ),
  },
  {
    id: "tasksopen",
    label: "3 children + 3 tasks, tasks open",
    server: (theme) =>
      serverWith(
        theme,
        "parent",
        [other, { ...parent, ...inBackground }, review, test, docs],
        talk,
      ),
    clicks: ["[data-tasks-toggle], .iv-tasks-sheet__line"],
  },
  {
    id: "onetask",
    label: "1 child + 1 task",
    server: (theme) =>
      serverWith(
        theme,
        "parent",
        [other, { ...parent, status: "in_background", backgroundTasks: tasks.slice(0, 1) }, review],
        talk,
      ),
  },
  {
    id: "childtasks",
    label: "Child + 3 tasks",
    server: (theme) =>
      serverWith(
        theme,
        "review",
        [other, { ...parent, title: LONG }, { ...review, ...inBackground }],
        talk,
      ),
  },
  {
    id: "approval",
    label: "Approval + 3 children + 3 tasks",
    server: (theme) =>
      serverWith(
        theme,
        "parent",
        [
          other,
          { ...parent, ...inBackground, status: "waiting", waitingFor: "approval" },
          review,
          test,
          docs,
        ],
        [
          ...talk,
          {
            type: "approval",
            requestId: "r1",
            toolCallId: "t0",
            name: "Bash",
            input: { command: "pnpm db:migrate" },
            decision: null,
          },
        ],
      ),
  },
  {
    id: "beside",
    label: "Another plugin's card + tasks",
    otherCard: true,
    server: (theme) =>
      serverWith(
        theme,
        "parent",
        [other, { ...parent, ...inBackground }, review, test, docs],
        talk,
      ),
  },
  {
    id: "live",
    label: "Statuses that change",
    server: (theme) => {
      const server = serverWith(theme, "parent", three, talk)
      const steps = [
        () => server.setStatus("review", "waiting", "question"),
        () => server.setStatus("test", "working"),
        () => server.setStatus("review", "working"),
        () => server.setStatus("test", "idle"),
        () => server.setStatus("review", "failed"),
        () => server.setStatus("test", "waiting", "approval"),
        () => server.setStatus("review", "working"),
      ]
      let next = 0
      setInterval(() => steps[next++ % steps.length]!(), 2500)
      return server
    },
  },
]

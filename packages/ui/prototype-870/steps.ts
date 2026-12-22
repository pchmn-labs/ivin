// PROTOTYPE for #870, throwaway. The fake to-dos, each with what the agent says and does for it.
import type { Case } from "./variants.ts"

interface Call {
  readonly name: string
  readonly kind: "read" | "search" | "command" | "edit"
  readonly input: object
  readonly extra?: object
}
interface Step {
  readonly todo: string
  readonly says: string
  readonly calls: readonly Call[]
}

const grep = (pattern: string): Call => ({ name: "Grep", kind: "search", input: { pattern }, extra: { output: "src/orders/list.tsx" } })
const read = (file: string): Call => ({ name: "Read", kind: "read", input: { file_path: `/dev/shop/${file}` } })
const bash = (command: string): Call => ({ name: "Bash", kind: "command", input: { command } })
const edit = (file: string): Call => ({
  name: "Edit",
  kind: "edit",
  input: { file_path: `/dev/shop/${file}`, old_string: "{ orders }", new_string: "{ orders = [] }" },
  extra: { fileChange: { path: `/dev/shop/${file}`, added: 1, removed: 1, created: false } },
})
const step = (todo: string, says: string, ...calls: Call[]): Step => ({ todo, says, calls })

const SHORT = [
  step("Find where the order list reads its first page", "I'll look for what reads the first page.", grep("OrderList"), read("src/orders/list.tsx")),
  step("Give the list an empty default", "The list maps over `orders` before the first page arrives. An empty default is enough.", edit("src/orders/list.tsx")),
  step("Add a test that renders an empty page", "The test renders the list with no order.", edit("src/orders/list.test.tsx"), bash("pnpm test src/orders")),
  step("Run the type checker", "The test passes. Now the types.", bash("pnpm typecheck")),
  step("Update the changelog", "No type error. One line in the changelog.", edit("CHANGELOG.md")),
]
const LONG = [
  step("Read the order, billing and shipping modules", "I'll read the three modules first.", read("src/orders/list.tsx"), read("src/billing/list.tsx"), read("src/shipping/list.tsx")),
  step("List every place that reads a page of orders", "All three read a page the same way. I'll find the other callers.", grep("readPage")),
  step("Move the page type to the contracts package", "Nine callers share one type, declared in the wrong package.", edit("packages/contracts/src/page.ts")),
  step("Return an empty page instead of null from the server", "The server is the only one to return `null`.", edit("server/orders.ts")),
  step("Update the order list to the new page type", "Now the callers, starting with the order list.", edit("src/orders/list.tsx")),
  step("Update the billing list", "Same change for billing.", edit("src/billing/list.tsx")),
  step("Update the shipping list", "And for shipping.", edit("src/shipping/list.tsx")),
  step("Remove the null checks the old type needed", "No caller can get `null` any more.", grep("=== null"), edit("src/orders/total.ts")),
  step("Update the order list so it keeps its scroll position when a page arrives while the user reads, in the window and in the sheet docked on the composer", "The list jumps when a page arrives above the row being read.", read("src/orders/list.tsx"), bash("pnpm test src/orders")),
  ...[
    "Test the empty order list",
    "Rename packages/orders/src/modules/pagination/rules/next-page-token-or-null.ts",
    "Test the empty billing list",
    "Test the empty shipping list",
    "Migrate the stored cursors",
    "Test the migration on a database with old cursors",
    "Run the type checker",
    "Run the whole test suite",
    "Measure the list with 10,000 orders",
    "Update the architecture document",
    "Update the changelog",
  ].map((todo) => step(todo, "")),
]

// One sentence of the agent and its calls. `todo` is the one in progress then: -1 before the list, the count after it.
export interface Entry {
  readonly id: string
  readonly todo: number
  readonly says: string
  readonly calls: readonly Call[]
}
type Work = readonly [says: string, ...calls: Call[]]

const entries = (before: readonly Work[], perTodo: readonly (readonly Work[])[], after: readonly Work[]): Entry[] => [
  ...before.map(([says, ...calls], k) => ({ id: `pre-${k}`, todo: -1, says, calls })),
  ...[...perTodo, after].flatMap((work, todo) =>
    work.map(([says, ...calls], k) => ({ id: k === 0 ? `todo-${todo}` : `todo-${todo}+${k}`, todo, says, calls })),
  ),
]

const LOOK: Work[] = [
  ["I'll reproduce the crash first.", bash("pnpm dev --seed empty")],
  ["It crashes in the list, not in the request. I'll check what changed there lately.", bash("git log --oneline -5 src/orders")],
]
const FIND: Work[] = [
  ["I'll look for what reads the first page.", grep("OrderList"), read("src/orders/list.tsx")],
  ["The list gets its page from a hook, so I'll read it too.", read("src/orders/use-page.ts")],
  ["The hook returns nothing until the first page arrives. That is the crash.", grep("usePage")],
]
const FIX: Work[] = [
  ["The list maps over `orders` before the page arrives. An empty default is enough.", edit("src/orders/list.tsx")],
  ["The total reads the same value, so it needs the default too.", read("src/orders/total.ts"), edit("src/orders/total.ts")],
  ["I'll check that the page now opens.", bash("pnpm dev --seed empty")],
]
const TEST: Work[] = [
  ["I'll follow the tests that are already there.", read("src/orders/list.test.tsx")],
  ["The test renders the list with no order.", edit("src/orders/list.test.tsx")],
  ["The render needs a query client, which the other tests get from a helper.", grep("renderWithClient"), edit("src/orders/list.test.tsx")],
  ["Now I'll run the tests of the module.", bash("pnpm test src/orders")],
]
const TYPES: Work[] = [
  ["The tests pass. Now the types.", bash("pnpm typecheck")],
  ["One error: the total still accepts `undefined`.", edit("src/orders/total.ts")],
  ["I'll run it again.", bash("pnpm typecheck")],
]
const CHANGELOG: Work[] = [
  ["No type error. I'll see how the changelog words a fix.", read("CHANGELOG.md")],
  ["One line under the next version.", edit("CHANGELOG.md")],
]
const REREAD: Work[] = [
  ["I'll read the whole change once more.", bash("git diff")],
  ["A comment in the test is out of date.", edit("src/orders/list.test.tsx")],
  ["Last, the whole test suite.", bash("pnpm test")],
]

const REAL = entries(LOOK, [FIND, FIX, TEST, TYPES, CHANGELOG], REREAD)
// The agent checks off the fix and its test together, once both are finished.
const LATE = entries(LOOK, [FIND, [...FIX, ...TEST], [], TYPES.slice(0, 2)], [])

export const stepsOf = (shown: Case): readonly Step[] => (shown === "long" ? LONG : SHORT)

export const entriesOf = (shown: Case): readonly Entry[] => {
  if (shown === "late" || shown === "caught") return LATE
  if (shown === "real" || shown === "live" || shown === "after") return REAL
  return stepsOf(shown).map(({ says, calls }, todo) => ({ id: `todo-${todo}`, todo, says, calls }))
}

// The entry each case stops at, when it is not the first one of the to-do in progress.
export const STOPS_AT: Partial<Record<Case, string>> = { real: "todo-2+3", after: "todo-5+2", late: "todo-1+6", caught: "todo-3+1", live: "pre-0" }

// Checked off in the same update as the one before it, so no work was done under its name.
export const withoutWork = (shown: Case, todo: number) => shown === "caught" && todo === 2

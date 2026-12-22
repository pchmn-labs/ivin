import type { FakeServer } from "../src/core/fake-server/types.ts"
import { message, serverWith, type Theme } from "./session.ts"

export interface Case {
  // Its value in the page's address.
  readonly id: string
  readonly label: string
  readonly server: (theme: Theme) => FakeServer
  // Selectors clicked in turn once the app shows, each as soon as it appears, such as to open a menu.
  readonly clicks?: ReadonlyArray<string>
}

const LONG_TITLE =
  "Fix the order list that crashes when the first page is empty and the customer has archived orders"

export const CASES: ReadonlyArray<Case> = [
  {
    id: "usual",
    label: "Usual",
    server: (theme) =>
      serverWith(theme, { title: "Fix the empty order list" }, [
        message("user", "The order list crashes when the first page is empty. Fix it."),
        message("assistant", "The list no longer crashes on an empty first page."),
      ]),
  },
  {
    id: "long",
    label: "Long text",
    server: (theme) =>
      serverWith(
        theme,
        { title: LONG_TITLE },
        Array.from({ length: 6 }, () => [
          message("user", `${LONG_TITLE}. Add a test for each case.`),
          message(
            "assistant",
            "`listOrders` read the first row before it checked the page. It now returns an empty page:\n\n```ts\nif (rows.length === 0) return { orders: [], next: null }\n```\n\nThe tests cover an empty first page, a customer with only archived orders and a last page that is exactly full.",
          ),
        ]).flat(),
      ),
  },
]

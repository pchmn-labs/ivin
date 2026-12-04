import type { CompletionItem } from "@ivin/plugin-api/ui"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { CompletionSheet } from "./completion-sheet.tsx"

const mount = (items: ReadonlyArray<CompletionItem>, width = 720) =>
  render(
    <div style={{ position: "relative", width, marginTop: 400 }}>
      <CompletionSheet
        open
        listId="sheet"
        trigger="#"
        title="Issues and pull requests"
        items={items}
        active={0}
        message={null}
        query="pay"
        onHover={() => {}}
        onPick={() => {}}
      />
    </div>,
  )

const pr: CompletionItem = {
  id: "pr-2279",
  label: "2279",
  icon: { name: "git-pull-request", tone: "hue-0" },
  title: "Retry a declined card once before showing the error",
  updatedAt: { epochMilliseconds: Date.now() - 3 * 3_600_000 },
  pills: [{ tone: "danger", status: "failed", text: "1 failing · 9 passed" }],
  labels: [
    { name: "area: payments", color: "#1d76db", match: [6, 7, 8] },
    { name: "priority: high" },
  ],
}

test("a row shows how long ago it changed, then its pills and labels on a second line", async () => {
  await mount([pr])
  const row = page.getByRole("option")
  await expect.element(row.getByText("3 h")).toBeVisible()
  await expect.element(row.getByText("1 failing · 9 passed")).toBeVisible()
  await expect.element(row.getByText("priority: high")).toBeVisible()
  const marked = row.getByText("area: payments").element().querySelectorAll("mark")
  expect([...marked].map((mark) => mark.textContent).join("")).toBe("pay")
})

test("labels that do not fit give way to a count from the end, never the pills", async () => {
  const labels = Array.from({ length: 12 }, (_, i) => ({ name: `customer-reported-${i}` }))
  await mount([{ ...pr, labels }], 420)
  const row = page.getByRole("option")
  await expect.element(row.getByText("1 failing · 9 passed")).toBeVisible()
  await expect.element(row.getByText(/^\+\d+$/)).toBeVisible()
  await expect.element(row.getByText("customer-reported-11")).not.toBeVisible()
})

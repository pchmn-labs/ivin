import type { CompletionFilter, CompletionItem } from "@ivin/plugin-api/ui"
import { useState } from "react"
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

function Repositories({ seen }: { seen: Array<ReadonlyArray<string>> }) {
  const [selected, setSelected] = useState<ReadonlyArray<string>>(["api", "web", "docs"])
  const filter: CompletionFilter = {
    label: "Repositories",
    menu: selected.length === 3 ? "All repositories" : `${selected.length} repositories`,
    options: ["api", "web", "docs"].map((id) => ({ id, label: id })),
    selected,
    onChange: (next) => {
      seen.push(next)
      setSelected(next)
    },
    count: (option) => String(option.length),
  }
  return (
    <div style={{ position: "relative", width: 720, marginTop: 400 }}>
      <CompletionSheet
        open
        listId="sheet"
        trigger="#"
        title="Issues and pull requests"
        items={[pr]}
        active={0}
        message={null}
        filters={[filter]}
        query=""
        onHover={() => {}}
        onPick={() => {}}
      />
    </div>
  )
}

test("a filter drawn as a menu keeps one option with Only, and turns them all back on from that option or the head", async () => {
  const seen: Array<ReadonlyArray<string>> = []
  await render(<Repositories seen={seen} />)
  await page.getByRole("button", { name: "All repositories" }).click()
  await page.getByRole("checkbox", { name: "web" }).hover()
  await page.getByRole("button", { name: "Only web" }).click()
  await page.getByRole("checkbox", { name: "web" }).hover()
  await page.getByRole("button", { name: "All repositories" }).click()
  await page.getByRole("checkbox", { name: "docs" }).click()
  await page
    .getByRole("group", { name: "Repositories" })
    .getByRole("button", { name: "All" })
    .click()
  expect(seen).toEqual([["web"], ["api", "web", "docs"], ["api", "web"], ["api", "web", "docs"]])
})

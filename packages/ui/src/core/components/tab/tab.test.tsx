import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { Tab, TabList } from "./tab.tsx"

const long = "a-file-name-long-enough-to-be-cut-by-the-tab-row-and-by-the-tab-bar.ts"

test.each(["bar", "row"] as const)(
  "a cut title in the %s fades out instead of ending in an ellipsis",
  async (look) => {
    await render(
      <div style={{ width: 160 }}>
        <TabList aria-label="Tabs">
          <Tab look={look} selected icon={null} title={long} onSelect={() => {}} />
        </TabList>
      </div>,
    )
    const title = page.getByTestId("tab-title").element() as HTMLElement
    expect(title.scrollWidth).toBeGreaterThan(title.clientWidth)
    expect(getComputedStyle(title).textOverflow).not.toBe("ellipsis")
    await expect.poll(() => getComputedStyle(title).maskImage).toContain("linear-gradient")
  },
)

test("a title that fits does not fade", async () => {
  await render(
    <TabList aria-label="Tabs">
      <Tab look="row" selected icon={null} title="a.ts" onSelect={() => {}} />
    </TabList>,
  )
  const title = page.getByTestId("tab-title").element() as HTMLElement
  expect(getComputedStyle(title).maskImage).toBe("none")
})

test("a middle click closes a tab, and arrows select the next one", async () => {
  const onClose = vi.fn()
  const onSelect = vi.fn()
  await render(
    <TabList aria-label="Tabs">
      <Tab
        look="row"
        selected
        icon={null}
        title="a.ts"
        onSelect={() => {}}
        close={{ label: "a.ts", onClose }}
      />
      <Tab look="row" selected={false} icon={null} title="b.ts" onSelect={onSelect} />
    </TabList>,
  )
  await page.getByRole("tab", { name: "a.ts" }).click({ button: "middle" })
  expect(onClose).toHaveBeenCalledOnce()

  await page.getByRole("tab", { name: "a.ts" }).click()
  await userEvent.keyboard("{ArrowRight}")
  await expect.poll(() => onSelect.mock.calls.length).toBe(1)
  await expect.element(page.getByRole("tab", { name: "b.ts" })).toHaveFocus()
})

test("an unsaved tab says so to screen readers", async () => {
  await render(
    <TabList aria-label="Tabs">
      <Tab
        look="row"
        selected
        icon={null}
        title="a.ts"
        unsaved
        onSelect={() => {}}
        close={{ label: "a.ts", onClose: () => {} }}
      />
    </TabList>,
  )
  await expect
    .element(page.getByRole("tab", { name: "a.ts" }))
    .toHaveAccessibleDescription("Unsaved edits")
})

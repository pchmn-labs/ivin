import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { LoadingRows } from "./loading-rows.tsx"

test("with a label the rows are announced as a status", async () => {
  await render(<LoadingRows label="Loading" />)
  await expect.element(page.getByRole("status", { name: "Loading" })).toBeVisible()
})

test("without a label the rows are hidden from assistive technology", async () => {
  const { container } = await render(<LoadingRows />)
  await expect
    .poll(() => container.querySelector(".iv-loading-rows")?.getAttribute("aria-hidden"))
    .toBe("true")
  expect(page.getByRole("status").elements()).toHaveLength(0)
})

test("in a flex row the rows take the row's width", async () => {
  const { container } = await render(
    <div style={{ display: "flex", width: 600 }}>
      <LoadingRows />
    </div>,
  )
  const rows = container.querySelector(".iv-loading-rows")!
  expect(rows.getBoundingClientRect().width).toBe(600)
})

import { afterEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { firePointer } from "../drag-reorder/test-pointer.ts"
import { Split } from "./split.tsx"
import "./split.test.css"

afterEach(() => localStorage.clear())

const mount = () =>
  render(
    <div className="test-split">
      <Split
        direction="row"
        label="Resize the list"
        name="test-split"
        defaultSize={200}
        min={120}
        max={320}
        first={<p data-testid="first">List</p>}
        second={<p>Detail</p>}
      />
    </div>,
  )

const width = () => page.getByTestId("first").element().parentElement!.getBoundingClientRect().width

test("the first pane takes the default size, and the pointer resizes it within the bounds", async () => {
  await mount()
  await expect.poll(width).toBe(200)

  const handle = page.getByRole("separator", { name: "Resize the list" }).element()
  const { right, top } = handle.getBoundingClientRect()
  firePointer(handle, "pointerdown", { clientX: right, clientY: top })
  firePointer(handle, "pointermove", { clientX: right + 60, clientY: top })
  firePointer(handle, "pointerup", { clientX: right + 60, clientY: top })
  await expect.poll(width).toBe(260)

  firePointer(handle, "pointerdown", { clientX: right + 60, clientY: top })
  firePointer(handle, "pointermove", { clientX: right + 400, clientY: top })
  firePointer(handle, "pointerup", { clientX: right + 400, clientY: top })
  await expect.poll(width).toBe(320)
})

test("the arrow keys resize the pane from its handle", async () => {
  await mount()
  ;(page.getByRole("separator", { name: "Resize the list" }).element() as HTMLElement).focus()
  await userEvent.keyboard("{ArrowLeft}{ArrowLeft}")
  await expect.poll(width).toBe(168)
})

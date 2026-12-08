import { useState } from "react"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { useDragReorder } from "./drag-reorder.ts"
import { firePointer } from "./test-pointer.ts"

const moved = (keys: ReadonlyArray<string>, key: string, target: string, after: boolean) => {
  const rest = keys.filter((other) => other !== key)
  const at = rest.indexOf(target) + (after ? 1 : 0)
  return [...rest.slice(0, at), key, ...rest.slice(at)]
}

function List({ onSelect }: { onSelect: (key: string) => void }) {
  const [keys, setKeys] = useState<ReadonlyArray<string>>(["a", "b", "c"])
  const drag = useDragReorder({
    axis: "y",
    keys,
    onMove: (key, target, placement) => setKeys(moved(keys, key, target, placement === "after")),
  })
  return (
    <ul>
      {keys.map((key) => (
        // oxlint-disable-next-line react/forbid-elements -- a bare list to drag in
        <li key={key} {...drag.item(key)} data-testid="item">
          <button type="button" onClick={() => onSelect(key)}>
            {key}
          </button>
        </li>
      ))}
    </ul>
  )
}

const items = () => [...document.querySelectorAll<HTMLElement>('[data-testid="item"]')]
const order = () => items().map((item) => item.textContent)

const pointer = (
  target: EventTarget,
  type: "pointerdown" | "pointermove" | "pointerup",
  clientY: number,
) => firePointer(target, type, { clientY })

const middle = (element: Element) => {
  const box = element.getBoundingClientRect()
  return box.top + box.height / 2
}

test("dragging an item past another's middle moves it there, without a click", async () => {
  const onSelect = vi.fn()
  await render(<List onSelect={onSelect} />)
  const [first, , third] = items()
  const from = middle(first!)
  pointer(first!.querySelector("button")!, "pointerdown", from)
  pointer(window, "pointermove", from + 2)
  expect(first!.dataset.reorder).toBeUndefined()

  pointer(window, "pointermove", middle(third!) + 2)
  expect(first!.dataset.reorder).toBe("drag")
  expect(third!.dataset.reorder).toBe("shift")
  pointer(window, "pointerup", middle(third!) + 2)
  first!.querySelector("button")!.click()

  await vi.waitFor(() => expect(order()).toEqual(["b", "c", "a"]))
  expect(items().every((item) => item.dataset.reorder === undefined)).toBe(true)
  expect(onSelect).not.toHaveBeenCalled()
})

test("Escape puts the dragged item back, and a press that does not move stays a click", async () => {
  const onSelect = vi.fn()
  await render(<List onSelect={onSelect} />)
  const [first, second] = items()
  pointer(first!, "pointerdown", middle(first!))
  pointer(window, "pointermove", middle(second!) + 4)
  await userEvent.keyboard("{Escape}")
  pointer(window, "pointerup", middle(second!) + 4)
  first!.querySelector("button")!.click()

  await vi.waitFor(() =>
    expect(items().every((item) => item.dataset.reorder === undefined)).toBe(true),
  )
  expect(order()).toEqual(["a", "b", "c"])

  expect(onSelect).not.toHaveBeenCalled()
  await page.getByRole("button", { name: "b" }).click()
  expect(onSelect).toHaveBeenCalledWith("b")
})

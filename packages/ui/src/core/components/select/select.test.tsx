import { useState } from "react"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { Select } from "./select.tsx"

const options = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
]

const setup = async (disabled = false) => {
  const onChange = vi.fn()
  function Harness() {
    const [value, setValue] = useState("apple")
    return (
      <Select
        label="Fruit"
        value={value}
        options={options}
        disabled={disabled}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
      />
    )
  }
  await render(<Harness />)
  return onChange
}

const field = () => page.getByRole("combobox", { name: "Fruit" })

test("the field is a select named by its label, showing its value", async () => {
  await setup()
  await expect.element(field()).toHaveTextContent("Apple")
})

test("from the keyboard, the arrows and Enter pick a value", async () => {
  const onChange = await setup()
  await expect.element(field()).toBeVisible()
  field().element().focus()
  await userEvent.keyboard("{ArrowDown}")
  await expect.element(page.getByRole("listbox")).toBeVisible()
  await userEvent.keyboard("{ArrowDown}")
  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith("banana"))
  await expect.element(field()).toHaveTextContent("Banana")
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument()
})

test("a typed letter jumps to the option it starts", async () => {
  const onChange = await setup()
  await expect.element(field()).toBeVisible()
  field().element().focus()
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByRole("listbox")).toBeVisible()
  await userEvent.keyboard("c")
  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith("cherry"))
})

test("Escape closes the popup and keeps the value", async () => {
  const onChange = await setup()
  await field().click()
  await expect
    .element(page.getByRole("option", { name: "Apple" }))
    .toHaveAttribute("aria-selected", "true")
  await userEvent.keyboard("{ArrowDown}")
  await userEvent.keyboard("{Escape}")
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument()
  expect(onChange).not.toHaveBeenCalled()
  await expect.element(field()).toHaveTextContent("Apple")
})

test("a click on an option picks it", async () => {
  const onChange = await setup()
  await field().click()
  await page.getByRole("option", { name: "Cherry" }).click()
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith("cherry"))
})

test("a disabled select does not open", async () => {
  await setup(true)
  await expect.element(field()).toBeDisabled()
  await field().click({ force: true })
  expect(page.getByRole("listbox").query()).toBeNull()
})

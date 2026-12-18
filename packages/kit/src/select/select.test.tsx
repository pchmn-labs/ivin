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

const setup = async () => {
  const onChange = vi.fn()
  function Harness() {
    const [value, setValue] = useState("apple")
    return (
      <Select
        label="Fruit"
        value={value}
        options={options}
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

test("a click on an option picks it", async () => {
  const onChange = await setup()
  await field().click()
  await page.getByRole("option", { name: "Cherry" }).click()
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith("cherry"))
})

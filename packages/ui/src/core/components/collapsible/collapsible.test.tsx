import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { Collapsible } from "./collapsible.tsx"

test("the keyboard opens and closes the panel from its button", async () => {
  await render(
    <Collapsible trigger="Details">
      <p>More</p>
    </Collapsible>,
  )
  const button = page.getByRole("button", { name: "Details" })
  await expect.element(button).toHaveAttribute("aria-expanded", "false")
  expect(page.getByText("More").query()).toBeNull()

  ;(button.element() as HTMLElement).focus()
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByText("More")).toBeVisible()
  await expect.element(button).toHaveAttribute("aria-expanded", "true")

  await userEvent.keyboard(" ")
  await expect.element(page.getByText("More")).not.toBeInTheDocument()
})

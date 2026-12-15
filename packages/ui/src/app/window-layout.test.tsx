import { DateTime } from "effect"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { mountApp } from "./test-app.tsx"

afterEach(() => {
  Reflect.deleteProperty(window, "ivin")
  localStorage.removeItem("ivin.window.layout")
})

test("choosing Floating cards in Settings moves the traffic lights at once", async () => {
  const told: Array<string> = []
  Object.assign(window, { ivin: { setWindowLayout: (layout: string) => told.push(layout) } })
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  await mountApp(server)
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  expect(told.at(-1)).toBe("plane")

  await page.getByRole("button", { name: "Settings" }).click()
  await page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Appearance" })
    .click()
  await page.getByRole("combobox", { name: "Layout" }).click()
  await page.getByRole("option", { name: "Floating cards" }).click()
  await page.getByRole("button", { name: "Back to sessions" }).click()

  await vi.waitFor(() => expect(told.at(-1)).toBe("panels"))
})

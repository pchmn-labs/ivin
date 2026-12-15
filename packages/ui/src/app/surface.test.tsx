import { DateTime } from "effect"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { mountApp } from "./test-app.tsx"

afterEach(() => {
  localStorage.removeItem("ivin.window.surface")
  delete document.documentElement.dataset.surface
})

test("choosing Relief in Settings gives the window its relief at once", async () => {
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  await mountApp(server)
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  expect(document.documentElement.dataset.surface).toBe("flat")

  await page.getByRole("button", { name: "Settings" }).click()
  await page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Appearance" })
    .click()
  await page.getByRole("combobox", { name: "Surfaces" }).click()
  await page.getByRole("option", { name: "Relief" }).click()

  await vi.waitFor(() => expect(document.documentElement.dataset.surface).toBe("relief"))
  expect(localStorage.getItem("ivin.window.surface")).toBe("relief")
})

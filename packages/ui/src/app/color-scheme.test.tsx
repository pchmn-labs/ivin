import { DateTime } from "effect"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { mountApp } from "./test-app.tsx"

afterEach(() => {
  Reflect.deleteProperty(window, "ivin")
})

test("choosing Dark in Settings tells the desktop app at once", async () => {
  const told: Array<string> = []
  Object.assign(window, { ivin: { setColorScheme: (scheme: string) => told.push(scheme) } })
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  await mountApp(server)
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  await vi.waitFor(() => expect(told.at(-1)).toBe("system"))

  await page.getByRole("button", { name: "Settings" }).click()
  await page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Appearance" })
    .click()
  await page.getByRole("combobox", { name: "Light or dark" }).click()
  await page.getByRole("option", { name: "Dark" }).click()

  await vi.waitFor(() => expect(told.at(-1)).toBe("dark"))
})

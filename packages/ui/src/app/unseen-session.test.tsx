import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { makeShopServer, mountApp } from "./test-app.tsx"

test("a session whose turn ends in another tab is marked seen once its tab is shown, not before", async () => {
  const server = makeShopServer()
  server.openTab("s1")
  server.openTab("s2")
  await mountApp(server)
  const tab = (title: string) => page.getByTestId("tab").filter({ hasText: title })
  await tab("Checkout flow").click()
  await expect.element(tab("Checkout flow")).toHaveAttribute("data-selected")

  server.setStatus("s2", "working")
  server.setStatus("s2", "idle")
  await expect.element(page.getByTestId("working-panel").getByText("Fix the cart")).toBeVisible()
  expect(server.markedSeen).toEqual([])

  await tab("Fix the cart").click()
  await vi.waitFor(() => expect(server.markedSeen).toEqual(["s2"]))
  await expect.element(page.getByTestId("working-panel")).not.toBeInTheDocument()
})

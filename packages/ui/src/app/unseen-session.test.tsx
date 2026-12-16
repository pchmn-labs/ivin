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
  await expect.element(tab("Fix the cart").getByText("Finished, not seen")).toBeInTheDocument()
  expect(server.markedSeen).toEqual([])

  await tab("Fix the cart").click()
  await vi.waitFor(() => expect(server.markedSeen).toEqual(["s2"]))
  await expect.element(page.getByTestId("working-panel")).not.toBeInTheDocument()
  await expect.element(tab("Fix the cart").getByText("Finished, not seen")).not.toBeInTheDocument()
})

test("the session on screen never shows the check when its turn ends", async () => {
  const server = makeShopServer()
  server.openTab("s1")
  await mountApp(server)
  const tab = page.getByTestId("tab").filter({ hasText: "Checkout flow" })
  await expect.element(tab).toHaveAttribute("data-selected")
  const shown: boolean[] = []
  const watch = new MutationObserver(() =>
    shown.push(document.querySelector("[data-done]") !== null),
  )
  watch.observe(document.body, { subtree: true, childList: true, attributes: true })

  server.setStatus("s1", "working")
  server.setStatus("s1", "idle")
  await vi.waitFor(() => expect(server.markedSeen).toEqual(["s1"]))
  watch.disconnect()
  expect(shown).not.toContain(true)
})

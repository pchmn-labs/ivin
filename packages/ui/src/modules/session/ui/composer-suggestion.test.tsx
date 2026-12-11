import { defaultSettings } from "@ivin/contracts/setting"
import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { field, view } from "./test-composer.tsx"

const mount = async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  server.sessions.set(
    "s1",
    makeTestSession({ id: "s1", title: "s1", started: true, promptSuggestion: "run the tests" }),
  )
  await render(view(server, "s1"))
  await expect.element(field()).toHaveAttribute("aria-placeholder", "run the tests")
  return server
}

const fieldText = () => (field().element() as HTMLElement).innerText

test("Tab puts the agent's suggestion in the empty field, and the send button takes it", async () => {
  const server = await mount()

  await field().click()
  await userEvent.keyboard("{Tab}")

  await expect.poll(fieldText).toBe("run the tests")
  await page.getByRole("button", { name: "Send" }).click()
  await expect.poll(() => server.sentMessages.map((m) => m.text)).toEqual(["run the tests"])
})

test("once the user types, Tab no longer takes the suggestion", async () => {
  await mount()

  await field().click()
  await userEvent.keyboard("go")
  await userEvent.keyboard("{Tab}")

  expect(fieldText()).toBe("go")
})

test("turning prompt suggestions off hides the suggestion already shown", async () => {
  const server = await mount()

  server.setUserSettings({
    settings: {
      ...defaultSettings,
      agents: { ...defaultSettings.agents, promptSuggestions: false },
    },
    problem: null,
  })

  await expect.element(field()).not.toHaveAttribute("aria-placeholder", "run the tests")
})

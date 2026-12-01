import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { pastedBlock } from "@ivin/contracts/pasted-text"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { addSession, field, mount, view } from "./test-composer.tsx"

const pasteText = (text: string) => {
  const data = new DataTransfer()
  data.setData("text/plain", text)
  field()
    .element()
    .dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
    )
}

const json = JSON.stringify(
  Array.from({ length: 2000 }, (_, id) => ({ id })),
  null,
  2,
)

test("a pasted text past 20 lines becomes a marker and a tile instead of text in the field", async () => {
  await mount()
  await expect.element(field()).toBeVisible()
  await field().click()
  await userEvent.keyboard("why ")

  const start = performance.now()
  pasteText(json)

  await expect
    .element(field().getByRole("img", { name: /^Pasted text · 6,002 lines$/ }))
    .toBeVisible()
  await expect.element(page.getByTestId("draft-pastes")).toBeVisible()
  expect(performance.now() - start).toBeLessThan(2000)
  expect((field().element() as HTMLElement).innerText).not.toContain('"id"')
})

test("a short paste stays text in the field", async () => {
  await mount()
  await field().click()
  pasteText("one\ntwo\nthree")

  await vi.waitFor(() => expect((field().element() as HTMLElement).innerText).toContain("three"))
  expect(page.getByTestId("draft-pastes").elements()).toHaveLength(0)
})

test("the agent gets the whole text where the marker stands", async () => {
  const { server } = await mount()
  await field().click()
  await userEvent.keyboard("why ")
  pasteText(json)
  await expect.element(page.getByTestId("draft-pastes")).toBeVisible()
  await userEvent.keyboard("{Enter}")

  await vi.waitFor(() =>
    expect(server.sentMessages.map((m) => m.text)).toEqual([`why ${pastedBlock(json)} `]),
  )
})

test("removing the tile removes the pasted text from the field", async () => {
  await mount()
  await field().click()
  pasteText(json)
  await expect.element(page.getByTestId("draft-pastes")).toBeVisible()

  await page.getByRole("button", { name: /^Remove the pasted text/ }).click()

  await expect.element(page.getByTestId("draft-pastes")).not.toBeInTheDocument()
  expect(field().getByRole("img").elements()).toHaveLength(0)
})

test("opening a tile shows the whole text in a dialog", async () => {
  await mount()
  await field().click()
  pasteText(json)

  await page
    .getByTestId("draft-pastes")
    .getByRole("button", { name: /^View the pasted text/ })
    .click()

  const dialog = page.getByRole("dialog")
  await expect.element(dialog.getByText("Pasted text", { exact: true })).toBeVisible()
  await expect.element(dialog.getByText("6,002 lines")).toBeVisible()
})

test("a sent message shows its pasted text as a marker and a tile that both open it", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1")
  server.seedItems("s1", [
    {
      id: "m1",
      sessionId: "s1",
      position: 0,
      at: 0,
      type: "message",
      role: "user",
      text: `why does this fail? ${pastedBlock(json)}`,
      images: [],
      steer: false,
    },
  ])
  await render(view(server, "s1"))

  await expect
    .element(page.getByRole("button", { name: /^View the pasted text/ }).first())
    .toBeVisible()
  expect(page.getByText('"id"').elements()).toHaveLength(0)
  expect(page.getByRole("button", { name: /^View the pasted text/ }).elements()).toHaveLength(2)

  await page
    .getByRole("button", { name: /^View the pasted text/ })
    .last()
    .click()
  await expect.element(page.getByRole("dialog").getByText("6,002 lines")).toBeVisible()
})

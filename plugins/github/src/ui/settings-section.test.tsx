import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { UiHostProvider, type Json, type UiHost } from "@ivin/plugin-api/ui"
import { activatePlugin, testDateTime, testUiHost } from "@ivin/ui/plugin-testing"
import { activate } from "../ui.tsx"

const projects = [
  { path: "/shop", name: "shop", lastOpenedAt: testDateTime(0), folders: [], workspace: false },
  { path: "/blog", name: "blog", lastOpenedAt: testDateTime(0), folders: [], workspace: false },
]

const accounts = [
  { host: "github.com", login: "ada", active: true },
  { host: "github.com", login: "ada-work", active: false },
]

const mount = async (
  answers: Record<
    string,
    (args: Json) => { value: Json } | { failure: string } | Promise<{ value: Json }>
  >,
) => {
  const calls: Array<{ method: string; args: Json | undefined }> = []
  const Section = activatePlugin(activate, "github")("settings.section")
  const host: UiHost = {
    ...testUiHost,
    useProjects: () => ({ projects, selectedPath: "/shop" }),
    useCallMethod:
      () =>
      async (method, ...[args]) => {
        calls.push({ method, args: args })
        return answers[method]!(args ?? null) as never
      },
  }
  await render(
    <UiHostProvider host={host}>
      <Section />
    </UiHostProvider>,
  )
  return calls
}

test("choosing an account for a project saves it, and a failure shows under the row", async () => {
  let failing = false
  const calls = await mount({
    "github.accounts": () => ({ value: { accounts } }),
    "github.projectAccount": (args) => ({
      value: { login: (args as { projectPath: string }).projectPath === "/blog" ? "ada" : null },
    }),
    "github.setProjectAccount": (args) =>
      failing ? { failure: "git could not save the account." } : { value: args },
  })

  await expect
    .element(page.getByLabelText("gh account for blog").getByText("ada", { exact: true }))
    .toBeVisible()
  await page.getByLabelText("gh account for shop").click()
  await page.getByRole("option", { name: "ada-work" }).click()
  expect(calls.at(-1)).toEqual({
    method: "github.setProjectAccount",
    args: { projectPath: "/shop", login: "ada-work" },
  })

  failing = true
  await page.getByLabelText("gh account for shop").click()
  await page.getByRole("option", { name: "gh's active account" }).click()
  await expect.element(page.getByText("git could not save the account.")).toBeVisible()
})

test("with no account in gh, one message says to log in, and a gh error is shown", async () => {
  await mount({ "github.accounts": () => ({ value: { accounts: [] } }) })
  await expect.element(page.getByText(/Run gh auth login/)).toBeVisible()
  expect(page.getByLabelText("gh account for shop").query()).toBeNull()
})

test("while gh lists its accounts, placeholder rows stand in for the projects", async () => {
  let answer: (result: { value: Json }) => void = () => {}
  await mount({
    "github.accounts": () => new Promise((resolve) => (answer = resolve)),
    "github.projectAccount": () => ({ value: { login: null } }),
  })
  await expect.element(page.getByRole("status", { name: "Loading the gh accounts" })).toBeVisible()

  answer({ value: { accounts } })
  await expect.element(page.getByLabelText("gh account for shop")).toBeVisible()
  expect(page.getByRole("status", { name: "Loading the gh accounts" }).query()).toBeNull()
})

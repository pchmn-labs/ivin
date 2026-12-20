import { RegistryProvider } from "@effect/atom-react"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { NoProject } from "./no-project.tsx"

const makeProjectServer = () => composeFakeServer(fakeProjectSlice())

const mount = (server: ReturnType<typeof makeProjectServer>) =>
  render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <NoProject />
    </RegistryProvider>,
  )

test("projects that cannot load say so with Retry, and Retry loads them", async () => {
  const server = makeProjectServer()
  server.failCalls("project.list")
  await mount(server)
  await expect.element(page.getByText("The projects could not be loaded.")).toBeVisible()

  server.recoverCalls("project.list")
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByText("No project open")).toBeVisible()
  expect(page.getByText("The projects could not be loaded.").query()).toBeNull()
})

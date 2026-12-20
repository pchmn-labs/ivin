import { RegistryProvider } from "@effect/atom-react"
import type { ExternalPlugin } from "@ivin/contracts/plugin"
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { ExternalPluginSheets } from "./external-plugin-sheets.tsx"

const installed: ExternalPlugin = {
  id: "hello",
  name: "Hello",
  state: "new",
  hash: "abc",
  files: [{ path: "src/ui.tsx", status: "A" }],
  diff: "",
  permissionsChanged: false,
  permissions: { harness: [], exec: [], fetch: ["example.com"], sessions: [] },
  hasServer: false,
  source: { url: "https://example.com/hello.git", path: null, ref: null, commit: "c0ffee" },
}

test("an installed plugin asks for trust with its source and permissions, and trusting sends the hash it showed", async () => {
  const server = composeFakeServer(fakePluginSlice())
  server.externalPlugins.push(installed)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <ExternalPluginSheets />
    </RegistryProvider>,
  )

  await expect.element(page.getByText("Run the plugin “Hello” you installed?")).toBeVisible()
  await expect
    .element(page.getByText(/Installed from https:\/\/example\.com\/hello\.git\./))
    .toBeVisible()
  await expect
    .element(page.getByRole("button", { name: "Trust all changes" }))
    .not.toBeInTheDocument()
  await page.getByRole("button", { name: "Review" }).click()
  await expect.element(page.getByText("example.com", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Trust this version" }).click()

  expect(server.externalTrusts).toEqual([{ id: "hello", hash: "abc" }])
  await expect
    .element(page.getByText("Run the plugin “Hello” you installed?"))
    .not.toBeInTheDocument()
})

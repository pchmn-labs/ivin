import { RegistryProvider } from "@effect/atom-react"
import { defineUi, useMiniAppRun } from "@ivin/plugin-api/ui"
import type { SlotProps } from "@ivin/plugin-api/ui"
import { DateTime } from "effect"
import { useState } from "react"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { makeTestSession } from "../core/test-session.ts"
import { SessionView } from "../modules/session/ui/session-view.tsx"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { PluginsProvider } from "./plugin-host.tsx"

const appId = "/p/.ivin/apps/pods"
const app = {
  id: appId,
  scope: "project",
  projectPath: "/p",
  name: "Pods",
  description: "",
  icon: "pods",
  display: "page",
  accent: null,
  permissions: [],
  methods: [],
  commands: [],
  hasEdit: false,
  trust: "new",
  permissionsChanged: false,
  hash: "h1",
  runs: [],
} as const

function Probe(_props: SlotProps["composer.above"]) {
  const [version, setVersion] = useState("v1")
  const { run, failure } = useMiniAppRun(appId, undefined, true, version)
  return (
    <div>
      <p>probe: {run?.state._tag ?? failure?.kind ?? "waiting"}</p>
      <button onClick={() => setVersion("v2")}>change</button>
    </div>
  )
}

const probing: UiPluginEntry = {
  manifest: { id: "probe" },
  activate: defineUi((ctx) => {
    ctx.slots.add("composer.above", Probe)
  }),
}

test("a refused attach is tried again when retryOn changes, and not before", async () => {
  const server = makeFakeServer({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.sessions.set("s1", makeTestSession({ id: "s1", projectPath: "/p", title: "Cart" }))
  server.openTab("s1")
  server.miniApps.set({ apps: [app], invalid: [] })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={[...builtinPlugins, probing]}>
        <SessionView projectPath="/p" sessionId="s1" />
      </PluginsProvider>
    </RegistryProvider>,
  )
  await expect.element(page.getByText("probe: notTrusted")).toBeVisible()

  server.miniApps.set({ apps: [{ ...app, trust: "trusted" }], invalid: [] })
  await new Promise((resolve) => setTimeout(resolve, 100))
  await expect.element(page.getByText("probe: notTrusted")).toBeVisible()

  await page.getByRole("button", { name: "change" }).click()
  await expect.element(page.getByText("probe: stopped")).toBeVisible()
})

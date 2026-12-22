import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import { selectBuiltinPlugins } from "../core/test-builtin-plugins.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { useContext, useEffect } from "react"
import type { AtomRegistry } from "effect/reactivity"
import { DateTime } from "effect"
import { expect } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { AppState } from "../core/test-app-state.tsx"
import {
  settingsPageOpenAtom,
  settingsSectionAtom,
} from "../modules/setting/atoms/settings-page.ts"
import { App } from "./app.tsx"

export const sections = () => page.getByRole("navigation", { name: "Settings sections" })
export let registryOfApp: AtomRegistry.AtomRegistry
export function CaptureRegistry() {
  const registry = useContext(RegistryContext)
  useEffect(() => {
    registryOfApp = registry
  }, [registry])
  return null
}

const settingsPlugins = selectBuiltinPlugins(
  "approvals",
  "browser",
  "changes",
  "composer",
  "files",
  "github",
  "messages",
  "questions",
  "sessions",
  "tool-calls",
  "working",
)

export const mountApp = async ({
  plugins = settingsPlugins,
  ...options
}: Pick<NonNullable<Parameters<typeof makeFakeServer>[0]>, "otherHarnesses"> & {
  plugins?: ReadonlyArray<UiPluginEntry>
} = {}) => {
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
    ...options,
  })
  await page.viewport(1280, 800)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <CaptureRegistry />
      <AppState />
      <App plugins={plugins} />
    </RegistryProvider>,
  )
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  return server
}

export const showSection = (key: string) => {
  registryOfApp.set(settingsSectionAtom, key)
  registryOfApp.set(settingsPageOpenAtom, true)
}
export const openSection = async (key: string, title: string) => {
  showSection(key)
  await expect.element(page.getByRole("heading", { name: title })).toBeVisible()
}

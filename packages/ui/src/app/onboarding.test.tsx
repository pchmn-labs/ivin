import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import { useContext } from "react"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import type { FakeServer } from "../core/fake-server/types.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { runCommand } from "../modules/command/atoms/run-command.ts"
import { App } from "./app.tsx"

function ShowOnboarding() {
  const registry = useContext(RegistryContext)
  return <button onClick={() => runCommand(registry, "onboarding.show")}>Show it</button>
}

const mount = (server: FakeServer) =>
  render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <App plugins={builtinPlugins} />
      <ShowOnboarding />
    </RegistryProvider>,
  )

afterEach(() => {
  localStorage.removeItem("ivin.window.surface")
  delete document.documentElement.dataset.surface
})

const onboarding = () => page.getByRole("region", { name: "Set up ivin" })

const claudeAt = (path: string | null) => ({ name: "claude", path, install: "npm i -g claude" })

const firstLaunch = (options: Parameters<typeof makeFakeServer>[0] = {}) => {
  const server = makeFakeServer(options)
  server.onboarding.due = true
  server.programs.set("claude", claudeAt("/usr/local/bin/claude"))
  return server
}

test("a first launch shows the onboarding; skipping it saves that it is done and shows the screen with no project", async () => {
  const server = firstLaunch()
  await mount(server)

  await expect.element(onboarding().getByText("/usr/local/bin/claude")).toBeVisible()
  await page.getByRole("button", { name: "Skip setup" }).click()

  await expect.element(page.getByText("No project open")).toBeVisible()
  expect(server.onboarding.finishCalls).toBe(1)
})

test("a missing agent shows how to install it, and Check again finds it once installed", async () => {
  const server = firstLaunch()
  server.programs.set("claude", claudeAt(null))
  await mount(server)

  await expect.element(onboarding().getByText("npm i -g claude")).toBeVisible()
  await expect
    .element(onboarding().getByRole("button", { name: "Continue without it" }))
    .toBeVisible()
  server.programs.set("claude", claudeAt("/opt/bin/claude"))
  await onboarding().getByRole("button", { name: "Check again" }).click()

  await expect.element(onboarding().getByText("/opt/bin/claude")).toBeVisible()
  await expect
    .element(onboarding().getByRole("button", { name: "Continue", exact: true }))
    .toBeVisible()
})

test("every agent shows with its check; with two installed, the one picked is the default for new sessions", async () => {
  const server = firstLaunch({ otherHarnesses: [{ id: "opencode", runOptions: null }] })
  await mount(server)

  await expect.element(onboarding().getByText("install opencode")).toBeVisible()
  await expect
    .element(onboarding().getByRole("button", { name: "Continue", exact: true }))
    .toBeVisible()
  expect(onboarding().getByRole("group", { name: "New sessions run on" }).query()).toBeNull()

  server.programs.set("opencode", {
    name: "opencode",
    path: "/usr/local/bin/opencode",
    install: "install opencode",
  })
  await onboarding().getByRole("button", { name: "Check again" }).click()
  await expect.element(onboarding().getByText("/usr/local/bin/opencode")).toBeVisible()
  await onboarding().getByRole("button", { name: "OpenCode" }).click()

  await vi.waitFor(() => expect(server.userSettings().agents.defaultHarness).toBe("opencode"))
})

test("a layout picked in the onboarding is written to the settings, and the command shows the onboarding again", async () => {
  const server = firstLaunch()
  const { container } = await mount(server)

  const next = onboarding().getByRole("button", { name: "Continue" })
  await expect.element(onboarding().getByText("/usr/local/bin/claude")).toBeVisible()
  await next.click()
  await expect.element(onboarding().getByRole("heading", { name: "GitHub" })).toBeVisible()
  await onboarding().getByRole("button", { name: "Continue without it" }).click()
  await onboarding().getByRole("button", { name: "Floating cards" }).click()
  await onboarding().getByRole("button", { name: "Relief" }).click()

  await vi.waitFor(() =>
    expect(
      container.querySelector(".iv-app:not([hidden])")?.getAttribute("data-window-layout"),
    ).toBe("panels"),
  )
  await vi.waitFor(() => expect(document.documentElement.dataset.surface).toBe("relief"))
  await page.getByRole("button", { name: "Skip setup" }).click()
  await expect.element(page.getByText("No project open")).toBeVisible()

  await page.getByRole("button", { name: "Show it" }).click()
  await expect.element(onboarding()).toBeVisible()
})

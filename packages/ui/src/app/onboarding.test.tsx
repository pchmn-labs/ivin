import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import { useContext } from "react"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer, type FakeServer } from "../core/fake-server-client.ts"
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

const onboarding = () => page.getByRole("region", { name: "Set up ivin" })

test("a first launch shows the onboarding; skipping it saves that it is done and shows the screen with no project", async () => {
  const server = makeFakeServer()
  server.onboarding.due = true
  await mount(server)

  await expect.element(onboarding().getByText("/usr/local/bin/claude")).toBeVisible()
  await page.getByRole("button", { name: "Skip setup" }).click()

  await expect.element(page.getByText("No project open")).toBeVisible()
  expect(server.onboarding.finishCalls).toBe(1)
})

test("a missing agent shows how to install it, and Check again finds it once installed", async () => {
  const server = makeFakeServer()
  server.onboarding.due = true
  server.onboarding.program = { name: "claude", path: null, install: "npm i -g claude" }
  await mount(server)

  await expect.element(onboarding().getByText("npm i -g claude")).toBeVisible()
  server.onboarding.program = {
    name: "claude",
    path: "/opt/bin/claude",
    install: "npm i -g claude",
  }
  await onboarding().getByRole("button", { name: "Check again" }).click()

  await expect.element(onboarding().getByText("/opt/bin/claude")).toBeVisible()
})

test("a layout picked in the onboarding is written to the settings, and the command shows the onboarding again", async () => {
  const server = makeFakeServer()
  server.onboarding.due = true
  const { container } = await mount(server)

  const next = onboarding().getByRole("button", { name: "Continue" })
  await expect.element(onboarding().getByText("/usr/local/bin/claude")).toBeVisible()
  await next.click()
  await expect.element(onboarding().getByRole("heading", { name: "GitHub" })).toBeVisible()
  await onboarding().getByRole("button", { name: "Continue without it" }).click()
  await onboarding().getByRole("button", { name: "Floating cards" }).click()

  await vi.waitFor(() =>
    expect(
      container.querySelector(".iv-app:not([hidden])")?.getAttribute("data-window-layout"),
    ).toBe("panels"),
  )
  await page.getByRole("button", { name: "Skip setup" }).click()
  await expect.element(page.getByText("No project open")).toBeVisible()

  await page.getByRole("button", { name: "Show it" }).click()
  await expect.element(onboarding()).toBeVisible()
})

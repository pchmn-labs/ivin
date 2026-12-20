import { RegistryProvider } from "@effect/atom-react"
import { defineUi, useCommandHandler } from "@ivin/plugin-api/ui"
import { useSyncExternalStore } from "react"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import type { UiPluginEntry } from "../../plugin/atoms/activate-plugin.ts"
import { SessionActions } from "./session-actions.tsx"

let pressed = false
const listeners = new Set<() => void>()
const run = vi.fn()
const usePressed = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => pressed,
  )

function Handler() {
  useCommandHandler("demo.toggle", () => {
    pressed = !pressed
    run()
    listeners.forEach((listener) => listener())
  })
  return null
}

const Badge = ({ sessionId }: { sessionId: string }) => <b data-testid="badge">{sessionId}!</b>
const Broken = (): never => {
  throw new Error("broken icon")
}

const plugin: UiPluginEntry = {
  manifest: { id: "demo" },
  activate: defineUi((ctx) => {
    ctx.commands.register("demo.toggle", { title: "Toggle", run: () => undefined })
    ctx.sessionActions.add({
      title: "Second",
      icon: Badge,
      command: "demo.toggle",
      order: 2,
      usePressed,
    })
    ctx.sessionActions.add({ title: "First", icon: "pin", command: "demo.toggle", order: 1 })
    ctx.sessionActions.add({ title: "Broken", icon: Broken, command: "demo.toggle", order: 3 })
  }),
}

test("a plugin's buttons come in order, draw a component icon, show the pressed state and run their command", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  const transcript = fakeTranscriptSlice()
  const server = composeFakeServer(
    fakeSessionSlice({ transcript: transcript.shared }),
    transcript,
    fakeSettingSlice(),
    fakeAnnotationSlice(),
    fakePluginSlice(),
  )
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ position: "relative", height: 600, width: 1000 }}>
        <PluginsProvider plugins={[...builtinPlugins, plugin]}>
          <Handler />
          <SessionActions sessionId="s1" placement="header" />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )
  const bar = page.getByRole("toolbar", { name: "Session actions" })
  await expect.element(bar.getByRole("button").first()).toBeInTheDocument()
  const names = bar
    .getByRole("button")
    .all()
    .map((button) => button.element().getAttribute("aria-label"))
  expect(names.slice(0, 6)).toEqual(["Browser", "Changes", "Terminal", "First", "Second", "Broken"])
  await expect.element(bar.getByTestId("badge")).toHaveTextContent("s1!")

  const second = bar.getByRole("button", { name: "Second" })
  await expect.element(second).toHaveAttribute("aria-pressed", "false")
  await second.click()
  expect(run).toHaveBeenCalledTimes(1)
  await expect.element(second).toHaveAttribute("aria-pressed", "true")
})

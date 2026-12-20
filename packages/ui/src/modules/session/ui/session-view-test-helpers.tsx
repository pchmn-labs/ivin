import { RegistryProvider } from "@effect/atom-react"
import type { Harness } from "@ivin/contracts/session"
import { statusLabel } from "@ivin/plugin-api/ui"
import { expect } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { SessionView } from "./session-view.tsx"

// The composer's field is a contenteditable, whose lines innerText keeps.
export const composerText = () =>
  (page.getByRole("textbox", { name: "Message" }).element() as HTMLElement).innerText

export const mountSession = async (
  status: "idle" | "working" | "waiting",
  harness: Harness = "claude",
) => {
  const server = makeFakeServer()
  server.openProject("/p")
  server.sessions.set("s1", makeTestSession({ id: "s1", title: "t", harness, status }))
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={builtinPlugins}>
        <SessionView projectPath="/p" sessionId="s1" />
      </PluginsProvider>
    </RegistryProvider>,
  )
  // The composer draws it only once the session has loaded; a message sent before is not a pending one.
  await expect
    .element(page.getByTestId("composer-session-status"))
    .toHaveTextContent(statusLabel(status))
  return server
}

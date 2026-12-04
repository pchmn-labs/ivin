import { RegistryProvider } from "@effect/atom-react"
import {
  defineUi,
  useBrowsableFolders,
  useFileOnScreen,
  useListFolder,
  useOpenFile,
} from "@ivin/plugin-api/ui"
import { DateTime } from "effect"
import { useEffect, useState } from "react"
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

const OTHER = "/p-worktree"

function Probe({ sessionId }: { sessionId: string }) {
  const listFolder = useListFolder()
  const openFile = useOpenFile()
  const { folders } = useBrowsableFolders(sessionId)
  const [names, setNames] = useState("")
  const working = useFileOnScreen(sessionId)
  const other = useFileOnScreen(sessionId, OTHER)
  useEffect(() => {
    void listFolder(sessionId, "", OTHER).then((listing) =>
      setNames(listing.kind === "listed" ? listing.entries.map((entry) => entry.name).join() : ""),
    )
  }, [listFolder, sessionId])
  return (
    <div>
      <p>listed: {names}</p>
      <p>browsable: {folders?.map((folder) => folder.branch).join()}</p>
      <p>working: {working ?? "none"}</p>
      <p>other: {other ?? "none"}</p>
      <button onClick={() => void openFile(sessionId, "a.md", undefined, OTHER)}>open</button>
    </div>
  )
}

const probing: UiPluginEntry = {
  manifest: { id: "probe" },
  activate: defineUi((ctx) => {
    ctx.slots.add("composer.above", ({ session }) => <Probe sessionId={session.id} />)
  }),
}

test("a file call with a folder acts in that folder, and a file shown there is on screen for it alone", async () => {
  const server = makeFakeServer({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.sessions.set("s1", makeTestSession({ id: "s1", projectPath: "/p", title: "Cart" }))
  server.openTab("s1")
  server.folders.set("/p", [{ name: "in-working.txt", kind: "file", ignored: false }])
  server.folders.set(OTHER, [{ name: "in-other.txt", kind: "file", ignored: false }])
  server.browsableFolders = [
    { path: "/p", branch: "main" },
    { path: OTHER, branch: "feature" },
  ]
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={[...builtinPlugins, probing]}>
        <SessionView projectPath="/p" sessionId="s1" />
      </PluginsProvider>
    </RegistryProvider>,
  )
  await expect.element(page.getByText("listed: in-other.txt")).toBeVisible()
  await expect.element(page.getByText("browsable: main,feature")).toBeVisible()

  await page.getByRole("button", { name: "open" }).click()
  await expect.element(page.getByText("other: a.md")).toBeVisible()
  await expect.element(page.getByText("working: none")).toBeVisible()
})

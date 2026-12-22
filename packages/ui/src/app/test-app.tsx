import { RegistryProvider } from "@effect/atom-react"
import type { FolderEntry } from "@ivin/contracts/file"
import type { SubView } from "@ivin/contracts/tab"
import { DateTime } from "effect"
import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import type { FakeServer } from "../core/fake-server/types.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { AppState } from "../core/test-app-state.tsx"
import { makeTestSession } from "../core/test-session.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { App } from "./app.tsx"

export const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

export const showFilesByKeybinding = async () => {
  // The files plugin adds this tab and ctrl+2 when it activates, after the app's first render.
  await expect
    .element(page.getByRole("tablist", { name: "Sidebar" }).getByRole("tab", { name: "Files" }))
    .toBeVisible()
  await userEvent.keyboard("{Control>}2{/Control}")
}

export const terminalReady = async () => {
  await expect.element(page.getByTestId("composer-status")).toBeInTheDocument()
  // The terminal plugin is active once its button is drawn.
  await expect
    .element(page.getByRole("button", { name: "Terminal", exact: true }).first())
    .toBeVisible()
  // A view opens only for a session of the project's list, which the sidebar shows.
  await expect
    .element(
      page.getByRole("region", { name: "Sessions" }).getByRole("button", { name: /Checkout flow/ }),
    )
    .toBeVisible()
}

// A trailing `/` makes a folder, a leading `!` an entry git ignores.
export const folder = (...names: string[]): ReadonlyArray<FolderEntry> =>
  names.map((raw) => {
    const ignored = raw.startsWith("!")
    const name = ignored ? raw.slice(1) : raw
    return name.endsWith("/")
      ? { name: name.slice(0, -1), kind: "folder", ignored }
      : { name, kind: "file", ignored }
  })

export const fileView = (path: string): SubView => ({ view: "files/file", params: { path } })

export const seedSubViews = (
  server: FakeServer,
  subViews: ReadonlyArray<SubView>,
  {
    selected = subViews.at(-1),
    fullWidth = false,
    sessionTabSelected = false,
  }: { selected?: SubView; fullWidth?: boolean; sessionTabSelected?: boolean } = {},
) =>
  server.subViews.set("s1", {
    sessionId: "s1",
    subViews,
    selected: selected ?? null,
    fullWidth,
    sessionTabSelected,
  })

export const mountApp = (
  server: FakeServer,
  {
    height,
    container,
    plugins = builtinPlugins,
  }: {
    height?: number
    container?: HTMLElement
    plugins?: ReadonlyArray<UiPluginEntry>
  } = {},
) =>
  render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <AppState />
      {height === undefined ? (
        <App plugins={plugins} />
      ) : (
        <div ref={(element) => element?.style.setProperty("height", `${height}px`)}>
          <App plugins={plugins} />
        </div>
      )}
    </RegistryProvider>,
    container && { container },
  )

export const shopProject = "/dev/shop"
export const shopWorktree = "/dev/shop/.worktrees/fix-cart"

export const makeShopServer = () => {
  const server = makeFakeServer({
    project: { path: shopProject, name: "shop", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  for (const [id, title, workingFolder] of [
    ["s1", "Checkout flow", shopProject],
    ["s2", "Fix the cart", shopWorktree],
  ] as const) {
    server.sessions.set(
      id,
      makeTestSession({
        id,
        title,
        projectPath: shopProject,
        workingFolder,
        inWorktree: workingFolder !== shopProject,
      }),
    )
  }
  return server
}

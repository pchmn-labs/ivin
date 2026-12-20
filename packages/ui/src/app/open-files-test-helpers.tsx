import { page } from "vitest/browser"
import type { FakeServer } from "../core/fake-server-client.ts"
import { folder, makeShopServer, mountApp, shopProject, shopWorktree } from "./test-app.tsx"

export const project = shopProject
export const worktree = shopWorktree

export const makeServer = () => {
  const server = makeShopServer()
  server.folders.set(project, folder("src/", "logo.png", "bundle.js", "gone.ts", "README.md"))
  server.folders.set(`${project}/src`, folder("main.ts"))
  server.folders.set(worktree, folder("notes.md"))
  server.files.set(`${project}/README.md`, { kind: "text", text: "# Shop\n" })
  server.files.set(`${project}/src/main.ts`, { kind: "text", text: 'export const shop = "open"\n' })
  server.files.set(`${project}/logo.png`, { kind: "binary" })
  server.files.set(`${project}/bundle.js`, {
    kind: "too_large",
    size: 3 * 1024 * 1024,
    limit: 2 * 1024 * 1024,
  })
  server.openTab("s2")
  server.openTab("s1")
  return server
}

export const mount = (server: FakeServer) => mountApp(server, { height: 800 })

export const showFiles = async () => {
  await page.getByRole("tablist", { name: "Sidebar" }).getByRole("tab", { name: "Files" }).click()
}
export const item = (name: string) => page.getByRole("treeitem", { name, exact: true })
export const card = () => page.getByRole("region", { name: "Open files" })
export const fileTab = (name: string) =>
  card().getByRole("tablist", { name: "Open files" }).getByRole("tab", { name })
export const code = (name: string) => page.getByRole("textbox", { name })
export const sessionTab = (title: string) => page.getByTestId("tab").filter({ hasText: title })

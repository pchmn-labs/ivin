import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  type Scenario,
  type Shot,
  askHowManyFiles,
  mod,
  openProject,
  openSettings,
} from "../app.ts"

const view = (title: string, icon: string) => ({
  title,
  icon,
  placements: ["side", "subView"],
  defaultPlacement: "side",
})

const MANIFEST = {
  name: "ivin-plugin-follow",
  version: "0.1.0",
  private: true,
  type: "module",
  ivin: {
    id: "follow",
    name: "follow",
    ui: "src/ui.tsx",
    views: { cards: view("Cards", "layout"), files: view("Files touched", "file") },
  },
}

const UI = `import { defineUi, ListRow, Stack, Text, useCommandHandler } from "@ivin/plugin-api/ui"
const Cards = () => (
  <Stack padding={3} gap={2}>
    <Text>The total is computed in cents, so it never drifts.</Text>
    <Text tone="muted">src/orders/total.ts</Text>
  </Stack>
)
const Files = () => (
  <Stack padding={2}>
    {["total.ts", "total.test.ts", "list.tsx"].map((name) => <ListRow key={name} title={name} />)}
  </Stack>
)
export const activate = defineUi((ctx) => {
  ctx.views.register("cards", { component: Cards })
  ctx.views.register("files", { component: Files })
  ctx.sessionActions.add({ command: "follow.open", title: "Follow the session", icon: "layout" })
  ctx.commands.register("follow.open", { title: "Follow the session" })
  ctx.slots.add("composer.above", ({ session }) => {
    useCommandHandler("follow.open", async () => {
      await ctx.views.open(session.id, "follow/cards", {})
      await ctx.views.open(session.id, "follow/files", {})
    })
    return null
  })
})
`

const run = async (shot: Shot) => {
  const { app, window, repo, sidebar, shoot } = shot
  // Wide enough for the sidebar, the chat, a file and the column.
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.setContentSize(1440, 860),
  )
  await openProject(shot)
  // Once the project's own plugin is trusted: each plugin asks in turn, in the same place.
  const folder = join(repo, ".ivin/plugins/follow/src")
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "../package.json"), JSON.stringify(MANIFEST))
  writeFileSync(join(folder, "ui.tsx"), UI)
  await window.getByRole("button", { name: "Review" }).click()
  await window.getByRole("button", { name: "Trust this version" }).click()
  await window.getByRole("button", { name: "Trust this version" }).waitFor({ state: "detached" })
  await askHowManyFiles(window)
  await window.getByRole("button", { name: "Follow the session" }).click()
  const column = window.getByRole("region", { name: "Side column" })
  await column.getByText("total.test.ts").waitFor()
  await shoot("beside-chat")
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "README.md", exact: true }).click()
  await window.getByRole("textbox", { name: "README.md" }).waitFor()
  await shoot("with-a-file")
  await column.getByRole("button", { name: "Cards", exact: true }).click()
  await column.getByRole("button", { name: "Actions of Cards" }).click()
  await window.getByRole("menuitem", { name: "Hide side column" }).waitFor()
  await shoot("folded-with-menu")
  await window.keyboard.press("Escape")
  await window.getByRole("button", { name: "Full width" }).click()
  await window.getByRole("button", { name: "Beside chat" }).waitFor()
  await shoot("full-width")
  await window.getByRole("button", { name: "Beside chat" }).click()
  const sections = await openSettings(window)
  await sections.getByRole("button", { name: "Appearance" }).click()
  await window.getByRole("combobox", { name: "Layout" }).click()
  await window.getByRole("option", { name: "Floating cards" }).click()
  await window.getByRole("listbox").waitFor({ state: "detached" })
  await window.keyboard.press(`${mod}+Comma`)
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await column.waitFor()
  await shoot("floating-cards")
}

export const sideColumn: Scenario = { name: "side-column", run }

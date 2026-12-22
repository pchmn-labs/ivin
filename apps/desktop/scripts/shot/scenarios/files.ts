import { copyFileSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { type Scenario, type Shot, openProject, desktopDir } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, repo, sidebar, shoot } = shot
  await openProject(shot)
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "orders", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "list.tsx", exact: true }).waitFor()
  await window.waitForFunction(() =>
    Array.from(document.querySelectorAll<HTMLImageElement>(".iv-tree__icon img")).every(
      (img) => img.complete && img.naturalWidth > 0,
    ),
  )
  await shoot("files-tab")
  await sidebar.getByRole("button", { name: "Search in files" }).click()
  await window.keyboard.type("order")
  await sidebar.getByText(/results? in \d+ files?/).waitFor()
  await shoot("files-search")
  await sidebar.getByRole("button", { name: "Back to the files" }).click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).waitFor()
  await sidebar.getByRole("button", { name: /^Folder shown:/ }).click()
  await window.getByRole("menuitemradio", { name: /docs-adr/ }).waitFor()
  await shoot("files-folder-menu")
  await window.getByRole("menuitemradio", { name: /docs-adr/ }).click()
  await sidebar.getByRole("button", { name: /^Folder shown: .*docs-adr/ }).waitFor()
  await shoot("files-other-folder")
  await sidebar.getByRole("button", { name: /^Folder shown:/ }).click()
  await window.getByRole("menuitemradio").first().click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).waitFor()
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "list.tsx", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "total.ts", exact: true }).click()
  await window.getByRole("textbox", { name: "total.ts" }).getByText("formatTotal").waitFor()
  await shoot("open-file")
  await window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab", { name: "total.ts" })
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: /^Show in / }).waitFor()
  await shoot("file-tab-menu")
  await window.keyboard.press("Escape")
  const longName = "order-total-with-discounts-taxes-and-shipping-rules.test.ts"
  writeFileSync(join(repo, longName), "")
  await sidebar.getByRole("treeitem", { name: longName, exact: true }).click()
  const longTab = window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab", { name: longName })
  await longTab.waitFor()
  await shoot("long-file-tab")
  await longTab.click({ button: "middle" })
  await longTab.waitFor({ state: "detached" })
  mkdirSync(join(repo, "assets"))
  copyFileSync(join(desktopDir, "build/icon.png"), join(repo, "assets/logo.png"))
  copyFileSync(join(desktopDir, "build/icon.svg"), join(repo, "assets/mark.svg"))
  for (const [name, file] of [
    ["image-file", "logo.png"],
    ["svg-file", "mark.svg"],
  ] as const) {
    if (file === "logo.png")
      await sidebar.getByRole("treeitem", { name: "assets", exact: true }).click()
    await sidebar.getByRole("treeitem", { name: file, exact: true }).click()
    await window.getByText(/^\d+ × \d+ · /).waitFor()
    await shoot(name)
  }
  await sidebar.getByRole("treeitem", { name: "total.ts", exact: true }).click()
  await window.getByRole("textbox", { name: "total.ts" }).getByText("formatTotal").waitFor()
  for (const [name, label] of [
    ["resize-files-card", "Resize the files card"],
    ["resize-sidebar", "Resize the sidebar"],
  ] as const) {
    const box = await window.getByRole("separator", { name: label }).boundingBox()
    if (box === null) throw new Error(`No handle: ${label}`)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await window.mouse.move(x, y)
    await window.mouse.down()
    await window.mouse.move(x + (name === "resize-sidebar" ? 12 : -12), y, { steps: 3 })
    await shoot(name)
    await window.mouse.up()
    await window.getByRole("separator", { name: label }).dblclick()
  }
  await window.getByRole("textbox", { name: "total.ts" }).getByText("formatTotal").first().click()
  await window.keyboard.type(" ")
  await window.keyboard.press(
    process.platform === "darwin" ? "Meta+Shift+Backspace" : "Control+Shift+Backspace",
  )
  await window.getByRole("dialog").waitFor()
  await shoot("archive-unsaved-edits")
  await window.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await window.keyboard.press(process.platform === "darwin" ? "Meta+S" : "Control+S")
  const card = window.getByRole("region", { name: "Open files" })
  await card.getByRole("button", { name: "Full width" }).click()
  await card.getByRole("button", { name: "Beside chat" }).waitFor()
  await shoot("full-width-file")
  await card.getByRole("tab", { name: "Session", exact: true }).click()
  await window.getByRole("textbox", { name: "Message" }).waitFor()
  await shoot("full-width-session")
  await window.evaluate(() => {
    document.documentElement.setAttribute("data-theme", "forest-dark")
    document.documentElement.setAttribute("data-surface", "relief")
    document.querySelector(".iv-app:not([hidden])")?.setAttribute("data-window-layout", "panels")
  })
  await shoot("full-width-session-panels-relief-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.documentElement.setAttribute("data-surface", "flat")
    document.querySelector(".iv-app:not([hidden])")?.setAttribute("data-window-layout", "plane")
  })
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await shoot("sidebar-hidden")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
}

export const files: Scenario = { name: "files", run }

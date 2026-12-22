import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import type { PluginState } from "./rules/plugin-state.ts"
import { nameOf } from "./rules/paths.ts"
import { FileViewOf } from "./ui/file-view.tsx"
import { ForgetClosedSessions } from "./ui/forget-closed-sessions.tsx"
import { GoToFileHost } from "./ui/go-to-file-host.tsx"

const FilesPanel = lazy(() =>
  import("./ui/files-panel.tsx").then((m) => ({ default: m.FilesPanel })),
)

export const activate = defineUi((ctx) => {
  const state: PluginState = {
    remembered: new Map(),
    collapseAll: new Set(),
    openGoToFile: new Set(),
    openSearch: new Set(),
    searchRequested: false,
    clipboard: null,
    handledReveal: 0,
    shownFolders: new Map(),
    onShownFolder: new Set(),
  }
  ctx.views.register("file", {
    component: FileViewOf,
    title: ({ path }) => (typeof path === "string" ? nameOf(path) : "File"),
  })
  ctx.slots.add("sidebar.panel", () => <FilesPanel state={state} />, {
    name: "panel",
    title: "Files",
    // Before Changes, and both before the panels of plugins that set no order.
    order: -2,
    icon: "folder",
    command: "files.show",
  })
  ctx.slots.add("window.overlay", () => <GoToFileHost state={state} />, { name: "goToFile" })
  ctx.slots.add("window.overlay", () => <ForgetClosedSessions state={state} />, {
    name: "forgetClosedSessions",
  })
  ctx.commands.register("files.show", {
    title: "Show files",
    run: () => ctx.sidebar.showPanel("panel"),
  })
  ctx.keybindings.add({ key: "ctrl+2", command: "files.show" })
  ctx.commands.register("files.collapseAll", {
    title: "Collapse all folders",
    run: () => state.collapseAll.forEach((run) => run()),
  })
  ctx.commands.register("files.goToFile", {
    title: "Go to file",
    run: () => state.openGoToFile.forEach((run) => run()),
  })
  ctx.keybindings.add({ key: "mod+p", command: "files.goToFile" })
  ctx.commands.register("files.searchText", {
    title: "Search in files",
    run: () => {
      state.searchRequested = true
      ctx.sidebar.showPanel("panel")
      state.openSearch.forEach((run) => run())
    },
  })
  ctx.keybindings.add({ key: "mod+shift+f", command: "files.searchText" })
  // Each runs on the Files tree's selection, handled while the tree has the focus.
  const treeCommands: ReadonlyArray<readonly [string, string, string | null]> = [
    ["files.newFile", "New file", null],
    ["files.newFolder", "New folder", null],
    ["files.rename", "Rename the selected file or folder", "f2"],
    ["files.delete", "Move the selected files to the trash", "mod+backspace"],
    ["files.cut", "Cut the selected files", "mod+x"],
    ["files.copy", "Copy the selected files", "mod+c"],
    ["files.paste", "Paste the copied files", "mod+v"],
    ["files.copyPath", "Copy the path of the selected files", "mod+alt+c"],
    ["files.copyRelativePath", "Copy the relative path of the selected files", "mod+alt+shift+c"],
  ]
  for (const [command, title, key] of treeCommands) {
    ctx.commands.register(command, { title })
    if (key !== null) ctx.keybindings.add({ key, command, when: "tree" })
  }
})

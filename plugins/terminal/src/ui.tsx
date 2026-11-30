import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { useShellLive } from "./hooks/use-shell-live.ts"
import { NewTerminalCommand, NewTerminalCorner } from "./ui/new-terminal.tsx"

const ShellView = lazy(() => import("./ui/shell-view.tsx").then((m) => ({ default: m.ShellView })))

export const activate = defineUi((ctx) => {
  ctx.views.register("shell", { component: ShellView, useLive: useShellLive })
  ctx.commands.register("terminal.new", { title: "New terminal", run: () => undefined })
  ctx.keybindings.add({ key: "ctrl+`", command: "terminal.new" })
  ctx.slots.add("window.overlay", () => <NewTerminalCommand notify={ctx.notify} />, {
    name: "commands",
  })
  ctx.views.addLauncher({ title: "Terminal", icon: "terminal", command: "terminal.new" })
  ctx.slots.add(
    "session.corner",
    ({ sessionId }) => <NewTerminalCorner sessionId={sessionId} notify={ctx.notify} />,
    { name: "corner" },
  )
  ctx.commands.register("terminal.find", { title: "Find in terminal", run: () => undefined })
  ctx.keybindings.add({ key: "mod+f", command: "terminal.find", when: "terminal" })
  // Where `mod` is Ctrl, Ctrl+F is the shell's forward-char.
  ctx.keybindings.add({ key: "ctrl+shift+f", command: "terminal.find", when: "terminal" })
})

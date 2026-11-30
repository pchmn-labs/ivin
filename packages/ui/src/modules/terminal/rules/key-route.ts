import type { KeyRoute } from "./terminal-emulator.ts"

// Keys with ⌘ or Ctrl that a keybinding of the window takes go to it; every other key goes to the shell.
export const routeKey = (
  event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "key">,
  boundToWindow: boolean,
  enterWhileExited: boolean,
): KeyRoute => {
  if (enterWhileExited && event.key === "Enter") return "handled"
  return (event.metaKey || event.ctrlKey) && boundToWindow ? "app" : "terminal"
}

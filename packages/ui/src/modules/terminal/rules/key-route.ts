import type { KeyRoute } from "./terminal-emulator.ts"

// A plain Ctrl+letter is a control character the shell reads (^W, ^R…), even when a window keybinding uses it.
const isControlCharacter = (
  event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "key">,
) =>
  event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && /^[a-z]$/i.test(event.key)

// While an input method composes, Enter confirms its text, which xterm.js must send first.
const isShiftEnter = (
  event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "key" | "isComposing">,
) =>
  event.key === "Enter" &&
  event.shiftKey &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.altKey &&
  !event.isComposing

// Keys with ⌘ or Ctrl that a keybinding of the window takes go to it; every other key goes to the shell.
export const routeKey = (
  event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "key" | "isComposing">,
  boundToWindow: boolean,
  enterWhileExited: boolean,
): KeyRoute => {
  if (enterWhileExited && event.key === "Enter") return "handled"
  if (isControlCharacter(event)) return "terminal"
  if (isShiftEnter(event)) return "newline"
  return (event.metaKey || event.ctrlKey) && boundToWindow ? "app" : "terminal"
}

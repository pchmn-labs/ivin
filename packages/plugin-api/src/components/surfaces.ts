import type { Ref } from "react"
import { hostComponent } from "./define-component.ts"

// A terminal's screen, filling its parent: its output, a find panel, and a row to start a new shell
// once the shell ended. What the user types and the screen's size go to the server.
export interface TerminalScreenProps {
  readonly sessionId: string
  readonly terminalId: string
  // Closes the view; offered by the "This terminal was closed." message when the terminal is gone.
  readonly onClose?: () => void
  // The command that opens the find panel; it runs while the focus is in the screen.
  readonly findCommand?: string
  readonly autoFocus?: boolean
}

export interface WebPageState {
  readonly url: string
  readonly title: string
  readonly canGoBack: boolean
  readonly canGoForward: boolean
  readonly loading: boolean
  // The page did not load; the component shows why, with a Retry, in its place.
  readonly failed: boolean
}

export interface WebPageAgent {
  // What it does, until a moment after a call; null between two calls.
  readonly action: string | null
}

export interface WebPageHandle {
  // Loads an http or https address; any other is ignored.
  readonly navigate: (url: string) => void
  readonly back: () => void
  readonly forward: () => void
  readonly reload: () => void
  readonly stop: () => void
  // Moves the keyboard focus into the page.
  readonly focus: () => void
}

// A web page filling its parent, laid by the desktop app over the window. It runs with no access to
// ivin, in a storage apart from ivin's; a link it opens in a new tab loads in place.
export interface WebPageProps {
  // Loaded when the page is created; a later change loads the new address.
  readonly url: string
  // Keeps the page (its history, its scroll) when this component unmounts: a WebPage that mounts
  // with the same key shows it again, while a `useKeepWebPage(key)` holds it. Without, it goes with the component.
  readonly pageKey?: string
  // A project's path: the page uses that project's own storage (cookies, site data). Without it, the
  // storage every other page shares. Read when the page is created; a kept page keeps its storage.
  readonly project?: string | undefined
  // A bar above the page: back, forward, reload, the address the user can edit, and Open in default browser.
  readonly bar?: boolean
  readonly onStateChange?: (state: WebPageState) => void
  readonly ref?: Ref<WebPageHandle>
}

export const TerminalScreen = hostComponent((c) => c.TerminalScreen)
export const WebPage = hostComponent((c) => c.WebPage)

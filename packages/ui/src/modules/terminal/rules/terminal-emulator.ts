export interface TerminalMatches {
  readonly index: number
  readonly count: number
}

// What the app asks of the emulator that draws a terminal; the xterm.js adapter is the only one.
export interface TerminalEmulator {
  readonly open: (element: HTMLElement) => void
  // A hidden terminal frees its WebGL context; a shown one gets it back.
  readonly setVisible: (visible: boolean) => void
  // `done` runs once the data is parsed, so the caller writes the next batch then.
  readonly write: (data: string, done: () => void) => void
  readonly reset: () => void
  // Fits the screen to its element; the new size.
  readonly fit: () => { readonly cols: number; readonly rows: number }
  readonly size: () => { readonly cols: number; readonly rows: number }
  readonly onInput: (listener: (data: string) => void) => void
  readonly onMatches: (listener: (matches: TerminalMatches) => void) => void
  readonly find: (query: string, direction: "next" | "previous", incremental: boolean) => void
  readonly clearFind: () => void
  readonly focus: () => void
  readonly refreshTheme: () => void
  readonly dispose: () => void
}

// `app`: a key the window's keybindings take; `handled`: the key does something else and goes nowhere;
// `newline`: the program gets a line break instead of Enter.
export type KeyRoute = "terminal" | "app" | "handled" | "newline"

export interface TerminalEmulatorOptions {
  readonly routeKey: (event: KeyboardEvent) => KeyRoute
  readonly openLink: (url: string, event: MouseEvent) => void
}

// Until the screen is drawn and measured.
export const DEFAULT_TERMINAL_SIZE = { cols: 80, rows: 24 }

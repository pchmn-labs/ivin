import { Terminal, type ITheme } from "@xterm/xterm"
import { FitAddon } from "@xterm/addon-fit"
import { SearchAddon } from "@xterm/addon-search"
import { UnicodeGraphemesAddon } from "@xterm/addon-unicode-graphemes"
import { WebLinksAddon } from "@xterm/addon-web-links"
import { WebglAddon } from "@xterm/addon-webgl"
import "@xterm/xterm/css/xterm.css"
import type { TerminalEmulator, TerminalEmulatorOptions } from "../rules/terminal-emulator.ts"
import { blinkUntilQuiet } from "./cursor-blink.ts"
import { mixHex, searchColors } from "../rules/search-colors.ts"

const tokenReader = (element: Element) => (name: string) =>
  getComputedStyle(element).getPropertyValue(name).trim()

const themeFromTokens = (token: (name: string) => string): ITheme => ({
  background: token("--iv-bg-card"),
  foreground: token("--iv-text-prose"),
  cursor: token("--iv-accent"),
  cursorAccent: token("--iv-bg-card"),
  selectionBackground: mixHex(token("--iv-accent"), token("--iv-bg-card"), 0.3),
  black: token("--iv-bg-raised"),
  red: token("--iv-danger"),
  green: token("--iv-project-hue-0"),
  yellow: token("--iv-project-hue-2"),
  blue: token("--iv-project-hue-1"),
  magenta: token("--iv-project-hue-3"),
  cyan: token("--iv-project-hue-5"),
  white: token("--iv-text-prose"),
  brightBlack: token("--iv-text-faint"),
  brightRed: token("--iv-danger"),
  brightGreen: token("--iv-accent"),
  brightYellow: token("--iv-attention"),
  brightBlue: token("--iv-project-hue-1"),
  brightMagenta: token("--iv-project-hue-3"),
  brightCyan: token("--iv-project-hue-5"),
  brightWhite: token("--iv-text"),
})

export const createXtermEmulator = ({
  routeKey,
  openLink,
}: TerminalEmulatorOptions): TerminalEmulator => {
  // Read on the host once open: a container may redefine a token, as the side card does `--iv-bg-card`.
  let token = tokenReader(document.documentElement)
  const term = new Terminal({
    fontFamily: token("--iv-font-terminal"),
    fontSize: 12,
    lineHeight: 1.4,
    cursorBlink: true,
    allowProposedApi: true,
    macOptionIsMeta: true,
    scrollback: 5_000,
    theme: themeFromTokens(token),
  })
  const fit = new FitAddon()
  const search = new SearchAddon()
  term.loadAddon(fit)
  term.loadAddon(search)
  term.loadAddon(new WebLinksAddon((event, url) => openLink(url, event)))
  term.loadAddon(new UnicodeGraphemesAddon())
  term.unicode.activeVersion = "15-graphemes"
  term.attachCustomKeyEventHandler((event) => {
    if (event.type !== "keydown") return routeKey(event) === "terminal"
    const route = routeKey(event)
    if (route === "handled") event.preventDefault()
    return route === "terminal"
  })
  const cursor = blinkUntilQuiet((blink) => {
    if (term.options.cursorBlink !== blink) term.options.cursorBlink = blink
  })
  term.onData(cursor.wake)
  let webgl: WebglAddon | null = null
  const dropWebgl = () => {
    webgl?.dispose()
    webgl = null
  }
  let shown = true
  const loadWebgl = () => {
    try {
      webgl = new WebglAddon()
      // The DOM renderer takes over when the context is lost.
      webgl.onContextLoss(dropWebgl)
      term.loadAddon(webgl)
    } catch {
      dropWebgl()
    }
  }
  return {
    open: (element) => {
      token = tokenReader(element)
      term.options.theme = themeFromTokens(token)
      term.open(element)
      term.textarea?.addEventListener("focus", cursor.wake)
      cursor.wake()
      loadWebgl()
    },
    setVisible: (visible) => {
      if (!term.element || visible === shown) return
      shown = visible
      if (!visible) return dropWebgl()
      loadWebgl()
      term.refresh(0, term.rows - 1)
    },
    write: (data, done) => {
      cursor.wake()
      term.write(data, done)
    },
    reset: () => term.reset(),
    fit: () => {
      fit.fit()
      return { cols: term.cols, rows: term.rows }
    },
    size: () => ({ cols: term.cols, rows: term.rows }),
    onInput: (listener) => void term.onData(listener),
    onMatches: (listener) =>
      void search.onDidChangeResults(({ resultIndex, resultCount }) =>
        listener({ index: resultIndex, count: resultCount }),
      ),
    find: (query, direction, incremental) => {
      if (query === "") return search.clearDecorations()
      const options = { incremental, decorations: searchColors(token) }
      if (direction === "next") search.findNext(query, options)
      else search.findPrevious(query, options)
    },
    // A found match is also selected, which outlives the decorations.
    clearFind: () => {
      search.clearDecorations()
      term.clearSelection()
    },
    focus: () => term.focus(),
    refreshTheme: () => {
      term.options.theme = themeFromTokens(token)
    },
    dispose: () => {
      cursor.stop()
      term.dispose()
    },
  }
}

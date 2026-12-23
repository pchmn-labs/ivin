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
import { wheelLines } from "../rules/wheel-lines.ts"

// What Option+Enter sends: zsh and the agents' CLIs read it as a line break.
const NEWLINE = "\x1b\r"

const tokenReader = (element: Element) => (name: string) =>
  getComputedStyle(element).getPropertyValue(name).trim()

const themeFromTokens = (token: (name: string) => string): ITheme => ({
  background: token("--iv-bg-card"),
  foreground: token("--iv-text-prose"),
  cursor: token("--iv-accent"),
  cursorAccent: token("--iv-bg-card"),
  selectionBackground: mixHex(token("--iv-accent"), token("--iv-bg-card"), 0.3),
  black: token("--iv-terminal-black"),
  red: token("--iv-terminal-red"),
  green: token("--iv-terminal-green"),
  yellow: token("--iv-terminal-yellow"),
  blue: token("--iv-terminal-blue"),
  magenta: token("--iv-terminal-magenta"),
  cyan: token("--iv-terminal-cyan"),
  white: token("--iv-terminal-white"),
  brightBlack: token("--iv-terminal-bright-black"),
  brightRed: token("--iv-terminal-bright-red"),
  brightGreen: token("--iv-terminal-bright-green"),
  brightYellow: token("--iv-terminal-bright-yellow"),
  brightBlue: token("--iv-terminal-bright-blue"),
  brightMagenta: token("--iv-terminal-bright-magenta"),
  brightCyan: token("--iv-terminal-bright-cyan"),
  brightWhite: token("--iv-terminal-bright-white"),
})

// xterm.js slows a trackpad to a third and reports one line per event to a program that reads the wheel.
const scrollProgramsByLine = (term: Terminal) => {
  let rest = 0
  term.attachCustomWheelEventHandler((event) => {
    const readsWheel = !["none", "x10"].includes(term.modes.mouseTrackingMode)
    const programScrolls = readsWheel || term.buffer.active.type === "alternate"
    const screen = term.element?.querySelector(".xterm-screen")
    // The line events dispatched below come back here and go through.
    if (!programScrolls || !screen || event.shiftKey) return true
    if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || event.deltaY === 0) return true
    event.preventDefault()
    const moved = wheelLines(rest, event.deltaY, screen.clientHeight / term.rows)
    rest = moved.rest
    for (let line = 0; line < Math.abs(moved.lines); line++) {
      screen.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaMode: WheelEvent.DOM_DELTA_LINE,
          deltaY: Math.sign(moved.lines),
          clientX: event.clientX,
          clientY: event.clientY,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
        }),
      )
    }
    return false
  })
}

export const createXtermEmulator = ({
  routeKey,
  openLink,
}: TerminalEmulatorOptions): TerminalEmulator => {
  // Read on the host once open: a container may redefine a token, as the side card does `--iv-bg-card`.
  let token = tokenReader(document.documentElement)
  // xterm.js activates a link on any button.
  const activateLink = (event: MouseEvent, url: string) => {
    if (event.button !== 2) openLink(url, event)
  }
  const term = new Terminal({
    fontFamily: token("--iv-font-terminal"),
    fontSize: 12,
    lineHeight: 1.4,
    cursorBlink: true,
    allowProposedApi: true,
    macOptionIsMeta: true,
    scrollback: 5_000,
    // A program set for a light terminal writes in black, which a dark theme would hide.
    minimumContrastRatio: 4.5,
    linkHandler: {
      activate: activateLink,
      // The text of such a link can hide another address.
      hover: (_event, url) => {
        if (term.element) term.element.title = url
      },
      leave: () => term.element?.removeAttribute("title"),
    },
    theme: themeFromTokens(token),
  })
  const fit = new FitAddon()
  const search = new SearchAddon()
  term.loadAddon(fit)
  term.loadAddon(search)
  term.loadAddon(new WebLinksAddon(activateLink))
  term.loadAddon(new UnicodeGraphemesAddon())
  term.unicode.activeVersion = "15-graphemes"
  term.attachCustomKeyEventHandler((event) => {
    if (event.type !== "keydown") return routeKey(event) === "terminal"
    const route = routeKey(event)
    if (route === "handled" || route === "newline") event.preventDefault()
    if (route === "newline") term.input(NEWLINE)
    return route === "terminal"
  })
  scrollProgramsByLine(term)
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

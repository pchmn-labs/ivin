import { useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useEffect, useImperativeHandle, useRef, type Ref } from "react"
import { focusAreas } from "../../keybinding/adapters/focus-areas.ts"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { keybindingsOf } from "../../keybinding/atoms/keybindings.ts"
import { eventKeys } from "../../keybinding/rules/key.ts"
import { findCommands } from "../../keybinding/rules/resolve-keybindings.ts"
import { outputQueueOf, terminalOutputOf } from "../atoms/terminal-output.ts"
import { resizeTerminalAtom } from "../atoms/resize-terminal.ts"
import { writeTerminalAtom } from "../atoms/write-terminal.ts"
import { routeKey } from "../rules/key-route.ts"
import { hasOutput, takeOutput } from "../rules/output-queue.ts"
import {
  DEFAULT_TERMINAL_SIZE,
  type TerminalEmulator,
  type TerminalMatches,
} from "../rules/terminal-emulator.ts"
import { useOpenWebLink } from "../../web-page/hooks/use-open-web-link.ts"
import { wantsOtherPlace } from "../../web-page/rules/web-link.ts"
import "./terminal-surface.css"

export interface TerminalSurfaceHandle {
  readonly focus: () => void
  readonly find: (query: string, direction: "next" | "previous", incremental?: boolean) => void
  readonly clearFind: () => void
  readonly size: () => { readonly cols: number; readonly rows: number }
}

interface TerminalSurfaceProps {
  readonly ref?: Ref<TerminalSurfaceHandle>
  readonly terminalId: string
  readonly sessionId: string
  readonly autoFocus?: boolean
  readonly onMatches?: (matches: TerminalMatches) => void
  // Replaces writing Enter to the shell, while the shell is not running.
  readonly onEnter?: () => void
}

const FRAME_LIMIT = 256_000

export function TerminalSurface({
  ref,
  terminalId,
  sessionId,
  autoFocus,
  onMatches,
  onEnter,
}: TerminalSurfaceProps) {
  const surface = useRef<HTMLDivElement>(null)
  const emulator = useRef<TerminalEmulator | null>(null)
  const queue = useAtomValue(outputQueueOf(terminalId))
  useAtomMount(terminalOutputOf(terminalId))
  useAtomMount(writeTerminalAtom)
  useAtomMount(resizeTerminalAtom)
  const write = useAtomSet(writeTerminalAtom)
  const resize = useAtomSet(resizeTerminalAtom)
  const keybindings = useAtomValue(keybindingsOf(isMac()))
  const openWebLink = useOpenWebLink()
  const latest = useRef({ onMatches, onEnter, keybindings, openWebLink, sessionId })
  useEffect(() => {
    latest.current = { onMatches, onEnter, keybindings, openWebLink, sessionId }
  })

  useImperativeHandle(ref, () => ({
    focus: () => emulator.current?.focus(),
    find: (query, direction, incremental = false) =>
      emulator.current?.find(query, direction, incremental),
    clearFind: () => emulator.current?.clearFind(),
    size: () => emulator.current?.size() ?? DEFAULT_TERMINAL_SIZE,
  }))

  useEffect(() => {
    const element = surface.current
    if (element === null) return
    let disposed = false
    let frame = 0
    let writing = false
    let sent: { cols: number; rows: number } | null = null
    let cleanup = () => {}

    // Escape belongs to the shell here, not to the dialog or the keybindings around the terminal.
    const keepEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.stopPropagation()
    }
    element.addEventListener("keydown", keepEscape)

    void import("../adapters/xterm-emulator.ts").then(({ createXtermEmulator }) => {
      if (disposed) return
      const term = createXtermEmulator({
        routeKey: (event) => {
          const bound =
            findCommands(latest.current.keybindings, eventKeys(event), focusAreas()).length > 0
          const route = routeKey(event, bound, latest.current.onEnter !== undefined)
          if (route === "handled" && event.type === "keydown") latest.current.onEnter?.()
          return route
        },
        openLink: (url, event) =>
          latest.current.openWebLink({
            url,
            sessionId: latest.current.sessionId,
            otherPlace: wantsOtherPlace(event, isMac()),
          }),
      })
      emulator.current = term
      term.open(element)
      term.onInput((data) => write({ terminalId, data }))
      term.onMatches((matches) => latest.current.onMatches?.(matches))

      const fit = () => {
        const visible = element.offsetParent !== null
        term.setVisible(visible)
        if (!visible) return
        const size = term.fit()
        if (sent?.cols === size.cols && sent.rows === size.rows) return
        sent = size
        resize({ terminalId, ...size })
      }
      const pump = () => {
        frame = 0
        if (disposed || writing || !hasOutput(queue)) return
        const { reset, data } = takeOutput(queue, FRAME_LIMIT)
        if (reset) term.reset()
        if (data === "") return schedule()
        writing = true
        term.write(data, () => {
          writing = false
          if (hasOutput(queue)) schedule()
        })
      }
      const schedule = () => {
        if (frame === 0 && !disposed) frame = requestAnimationFrame(pump)
      }
      queue.wake = schedule
      schedule()

      let fitFrame = 0
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(fitFrame)
        fitFrame = requestAnimationFrame(fit)
      })
      observer.observe(element)
      fit()
      if (autoFocus) requestAnimationFrame(() => term.focus())

      const theme = new MutationObserver(() => term.refreshTheme())
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
      const scheme = matchMedia("(prefers-color-scheme: dark)")
      const onScheme = () => term.refreshTheme()
      scheme.addEventListener("change", onScheme)

      cleanup = () => {
        cancelAnimationFrame(fitFrame)
        observer.disconnect()
        theme.disconnect()
        scheme.removeEventListener("change", onScheme)
        queue.wake = null
        term.dispose()
        emulator.current = null
      }
    })

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      element.removeEventListener("keydown", keepEscape)
      cleanup()
    }
  }, [terminalId, queue, write, resize, autoFocus])

  return (
    <div className="iv-terminal-surface" data-keybinding-area="terminal">
      <div ref={surface} className="iv-terminal-surface__host" />
    </div>
  )
}

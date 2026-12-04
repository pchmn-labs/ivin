import {
  javascriptLanguage,
  jsxLanguage,
  tsxLanguage,
  typescriptLanguage,
} from "@codemirror/lang-javascript"
import type { Language } from "@codemirror/language"
import { setDiagnostics } from "@codemirror/lint"
import {
  LSPClient,
  LSPPlugin,
  closeReferencePanel,
  findReferences,
  hoverTooltips,
  signatureHelp,
  type LSPClientExtension,
} from "@codemirror/lsp-client"
import { Prec, type Extension } from "@codemirror/state"
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  closeHoverTooltips,
  hasHoverTooltips,
  keymap,
  tooltips,
} from "@codemirror/view"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { type LspDiagnostic, toViewDiagnostic } from "../rules/diagnostics.ts"
import type { Relay } from "../rules/relay.ts"
import { completion } from "./completion.ts"
import { goToDefinition } from "./go-to-definition.ts"
import type { EditorCommands } from "../../keybinding/adapters/editor-command-keys.ts"
import { signatureKeys } from "./signature-keys.ts"
import { SharedWorkspace, type WorkspaceHost } from "./shared-workspace.ts"

const SYNC_DELAY_MS = 300
// The first answer of a server loads the whole project.
const REQUEST_TIMEOUT_MS = 30_000

const HIGHLIGHTED_LANGUAGES: Readonly<Record<string, Language>> = {
  ts: typescriptLanguage,
  typescript: typescriptLanguage,
  tsx: tsxLanguage,
  js: javascriptLanguage,
  javascript: javascriptLanguage,
  jsx: jsxLanguage,
}

const BLOCKED_TAGS = "script, iframe, object, embed, style, link, meta, base, form"

// Hover text carries the JSDoc of project code, which may hold HTML.
const sanitizeHTML = (html: string): string => {
  const body = new DOMParser().parseFromString(html, "text/html").body
  for (const element of body.querySelectorAll(BLOCKED_TAGS)) element.remove()
  for (const element of body.querySelectorAll("*")) {
    for (const { name, value } of Array.from(element.attributes)) {
      if (name.startsWith("on") || /^\s*javascript:/i.test(value)) element.removeAttribute(name)
    }
  }
  return body.innerHTML
}

interface DiagnosticReport {
  readonly kind: "full" | "unchanged"
  readonly items?: ReadonlyArray<LspDiagnostic>
}

// tsgo answers `textDocument/diagnostic` and never publishes, so each editor asks after each change.
const pullDiagnostics = ViewPlugin.fromClass(
  class {
    private timer: ReturnType<typeof setTimeout> | undefined
    private latest = 0
    private destroyed = false
    private readonly workspace: SharedWorkspace | undefined
    private readonly refresh = (delayMs: number) => this.schedule(delayMs)

    constructor(private readonly view: EditorView) {
      this.workspace = LSPPlugin.get(view)?.client.workspace as SharedWorkspace | undefined
      this.workspace?.staleDiagnostics.add(this.refresh)
      this.schedule(0)
    }

    update(update: ViewUpdate) {
      if (update.docChanged) this.schedule(SYNC_DELAY_MS)
    }

    destroy() {
      this.destroyed = true
      this.workspace?.staleDiagnostics.delete(this.refresh)
      clearTimeout(this.timer)
    }

    private schedule(delay: number) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => void this.pull(), delay)
    }

    private async pull() {
      const plugin = LSPPlugin.get(this.view)
      if (!plugin || this.destroyed) return
      const { client, uri } = plugin
      if (this.workspace?.getFile(uri)?.views[0] !== this.view) return
      const request = ++this.latest
      try {
        await client.initializing
        if (!client.serverCapabilities?.diagnosticProvider) return
        client.sync()
        const report = await client.withMapping(async (mapping) => {
          const result = await client.request<unknown, DiagnosticReport>(
            "textDocument/diagnostic",
            {
              textDocument: { uri },
            },
          )
          if (result.kind !== "full") return null
          const offsetOf = (position: { line: number; character: number }) =>
            mapping.mapPosition(uri, position, 1)
          return (result.items ?? []).map((item) => toViewDiagnostic(item, offsetOf))
        })
        if (report === null || request !== this.latest || this.destroyed) return
        const { length } = this.view.state.doc
        this.view.dispatch(
          setDiagnostics(
            this.view.state,
            report.map((item) => ({
              ...item,
              from: Math.min(item.from, length),
              to: Math.min(item.to, length),
            })),
          ),
        )
      } catch {
        // A request that timed out or lost its server is asked again after the next change.
      }
    }
  },
)

const diagnostics = (): LSPClientExtension => ({
  clientCapabilities: {
    textDocument: {
      diagnostic: { tagSupport: { valueSet: [1, 2] } },
    },
    workspace: { diagnostics: { refreshSupport: true } },
  },
  editorExtension: pullDiagnostics,
})

const hasMod = (event: MouseEvent | KeyboardEvent) => (isMac() ? event.metaKey : event.ctrlKey)

const underlined = Decoration.mark({ class: "iv-lsp-link" })

// Mod over a symbol underlines it, and Mod-click goes to its definition.
const modClick = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet = Decoration.none
    private pointer: { x: number; y: number } | null = null
    private mod = false
    private linked: { from: number; to: number } | null = null

    constructor(private readonly view: EditorView) {
      document.addEventListener("keydown", this.onKey)
      document.addEventListener("keyup", this.onKey)
      window.addEventListener("blur", this.onBlur)
    }

    destroy() {
      document.removeEventListener("keydown", this.onKey)
      document.removeEventListener("keyup", this.onKey)
      window.removeEventListener("blur", this.onBlur)
    }

    point(pointer: { x: number; y: number } | null, mod: boolean) {
      this.pointer = pointer
      this.mod = mod
      const pos = pointer && mod ? this.view.posAtCoords(pointer) : null
      const word = pos === null ? null : this.view.state.wordAt(pos)
      if (word?.from === this.linked?.from && word?.to === this.linked?.to) return
      this.linked = word
      this.decorations = word
        ? Decoration.set([underlined.range(word.from, word.to)])
        : Decoration.none
      this.view.update([])
    }

    private readonly onKey = (event: KeyboardEvent) => {
      if (hasMod(event) !== this.mod) this.point(this.pointer, hasMod(event))
    }

    private readonly onBlur = () => this.point(this.pointer, false)
  },
  {
    decorations: (plugin) => plugin.decorations,
    eventHandlers: {
      mousemove(event) {
        this.point({ x: event.clientX, y: event.clientY }, hasMod(event))
      },
      mouseleave() {
        this.point(null, false)
      },
      mousedown(event, view) {
        if (!hasMod(event) || event.button !== 0) return false
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
        if (pos === null) return false
        view.dispatch({ selection: { anchor: pos } })
        goToDefinition(view)
        this.point(null, false)
        return true
      },
    },
  },
)

// Escape closes what the server's features opened before the editor takes it for itself.
const closeOverlays = (view: EditorView) => {
  if (closeReferencePanel(view)) return true
  if (!hasHoverTooltips(view.state)) return false
  view.dispatch({ effects: closeHoverTooltips })
  return true
}

const keys = Prec.highest(
  keymap.of([
    { key: "F12", run: goToDefinition, preventDefault: true },
    { key: "Shift-F12", run: findReferences, preventDefault: true },
    { key: "Escape", run: closeOverlays },
  ]),
)

export interface LanguageClientHandle {
  // The editor extensions that give a file the server's features.
  readonly extensionsFor: (file: {
    readonly uri: string
    readonly languageId: string
    readonly host: WorkspaceHost
    readonly commands: EditorCommands
  }) => Extension
}

const handles = new WeakMap<Relay, LanguageClientHandle>()

export const languageClientFor = (relay: Relay, rootUri: string): LanguageClientHandle => {
  const known = handles.get(relay)
  if (known) return known
  const client = new LSPClient({
    rootUri,
    timeout: REQUEST_TIMEOUT_MS,
    workspace: (owner) => new SharedWorkspace(owner),
    sanitizeHTML,
    // tsgo fences examples as "ts import.meta.vitest": only the first word names the language.
    highlightLanguage: (name) =>
      HIGHLIGHTED_LANGUAGES[name.trim().split(/\s+/, 1)[0]!.toLowerCase()] ?? null,
    extensions: [hoverTooltips(), diagnostics(), completion()],
  })
  const workspace = client.workspace as SharedWorkspace
  relay.onDiagnosticsStale = (delayMs) => workspace.staleDiagnostics.forEach((ask) => ask(delayMs))
  relay.onClose = () => client.disconnect()
  client.connect(relay.transport)
  // Its notifications wait on this without a catch, so a rejection would go unhandled; this client is replaced on retry.
  client.initializing = client.initializing.catch(() => {
    relay.onInitializeFailed?.()
    return new Promise<null>(() => {})
  })
  const handle: LanguageClientHandle = {
    extensionsFor: ({ uri, languageId, host, commands }) => [
      client.plugin(uri, languageId),
      ViewPlugin.define(() => {
        workspace.host = host
        return {
          destroy: () => {
            if (workspace.host === host) workspace.host = null
          },
        }
      }),
      signatureHelp({ keymap: false }),
      signatureKeys(commands),
      tooltips({ parent: document.body }),
      modClick,
      keys,
    ],
  }
  handles.set(relay, handle)
  return handle
}

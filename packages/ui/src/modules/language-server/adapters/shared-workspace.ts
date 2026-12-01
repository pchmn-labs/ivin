import { LSPPlugin, Workspace, type WorkspaceFile } from "@codemirror/lsp-client"
import { ChangeSet, Text } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import { sameUri } from "../rules/file-uri.ts"

export interface WorkspaceHost {
  // The text of a file no editor has open, for the references panel.
  readonly readFile: (uri: string) => Promise<string | null>
  // Shows the file in the app, with `line` selected; its editor then calls `openFile`.
  readonly open: (uri: string, line?: number) => void
}

interface OpenFile extends WorkspaceFile {
  readonly views: Array<EditorView>
  // The editor that fed the server closed, so the next one's text replaces the server's copy.
  handedOver: boolean
}

const DISPLAY_TIMEOUT_MS = 4000

// One file can be open in several editors; the first one feeds the server.
export class SharedWorkspace extends Workspace {
  files: Array<OpenFile> = []
  // Of the editor that opened a file last: sessions that share a server share its files.
  host: WorkspaceHost | null = null
  // What each editor runs to ask the server for its diagnostics again.
  readonly staleDiagnostics = new Set<(delayMs: number) => void>()
  private versions = new Map<string, number>()
  private waiting: Array<{ uri: string; resolve: (view: EditorView | null) => void }> = []

  private nextVersion(uri: string) {
    const version = (this.versions.get(uri) ?? -1) + 1
    this.versions.set(uri, version)
    return version
  }

  override getFile(uri: string): OpenFile | null {
    return this.files.find((file) => sameUri(file.uri, uri)) ?? null
  }

  override syncFiles() {
    const updates = []
    for (const file of this.files) {
      const feeder = file.views[0]
      const plugin = feeder && LSPPlugin.get(feeder)
      if (!feeder || !plugin) continue
      for (const other of file.views.slice(1)) LSPPlugin.get(other)?.clear()
      const prevDoc = file.doc
      const changes = file.handedOver
        ? ChangeSet.of({ from: 0, to: prevDoc.length, insert: feeder.state.doc }, prevDoc.length)
        : plugin.unsyncedChanges
      if (changes.empty) continue
      updates.push({ file, prevDoc, changes })
      file.handedOver = false
      file.doc = feeder.state.doc
      file.version = this.nextVersion(file.uri)
      plugin.clear()
    }
    return updates
  }

  override openFile(uri: string, languageId: string, view: EditorView) {
    const known = this.getFile(uri)
    if (known) known.views.push(view)
    else {
      const file: OpenFile = {
        uri,
        languageId,
        version: this.nextVersion(uri),
        doc: view.state.doc,
        views: [view],
        handedOver: false,
        getView: (main) => (main && file.views.includes(main) ? main : (file.views[0] ?? null)),
      }
      this.files.push(file)
      this.client.didOpen(file)
    }
    const waiting = this.waiting.filter((entry) => sameUri(entry.uri, uri))
    this.waiting = this.waiting.filter((entry) => !waiting.includes(entry))
    for (const entry of waiting) entry.resolve(view)
  }

  override closeFile(uri: string, view: EditorView) {
    const file = this.getFile(uri)
    const index = file?.views.indexOf(view) ?? -1
    if (!file || index < 0) return
    // The text typed since the last sync still belongs to the server's copy.
    if (index === 0) this.client.sync()
    file.views.splice(index, 1)
    if (file.views.length === 0) {
      this.files = this.files.filter((open) => open !== file)
      this.client.didClose(file.uri)
    } else if (index === 0) {
      file.handedOver = true
      this.client.sync()
    }
  }

  override async requestFile(uri: string): Promise<WorkspaceFile | null> {
    const open = this.getFile(uri)
    if (open) return open
    const text = await this.host?.readFile(uri)
    if (text === null || text === undefined) return null
    return {
      uri,
      languageId: "",
      version: 0,
      doc: Text.of(text.split(/\r\n?|\n/)),
      getView: () => null,
    }
  }

  override displayFile(uri: string): Promise<EditorView | null> {
    this.host?.open(uri)
    const shown = this.getFile(uri)?.getView()
    if (shown) return Promise.resolve(shown)
    return new Promise((resolve) => {
      const entry = { uri, resolve }
      this.waiting.push(entry)
      setTimeout(() => {
        if (!this.waiting.includes(entry)) return
        this.waiting = this.waiting.filter((other) => other !== entry)
        resolve(null)
      }, DISPLAY_TIMEOUT_MS)
    })
  }
}

import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Extension } from "@codemirror/state"
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react"
import { AsyncResult, Atom } from "effect/reactivity"
import type * as LanguageClientAdapter from "../adapters/language-client.ts"
import { useOpenFileLink } from "../../file/hooks/use-open-file-link.ts"
import { folderChangesOf } from "../../file/atoms/watch-folder.ts"
import {
  connectionOf,
  languageServerKeyOf,
  languageServerOf,
  readLanguageFileAtom,
  reresolveLanguageServerAtom,
  restartLanguageServer,
  showLanguageServerView,
} from "../atoms/language-server.ts"
import { useEditorCommands } from "../../keybinding/hooks/use-editor-commands.ts"
import { fileUri } from "../rules/file-uri.ts"
import { languageIdOf } from "../rules/language-id.ts"
import { noticeOf, type LanguageNotice } from "../rules/notice.ts"
import { useDocumentVisible } from "./use-document-visible.ts"

type Adapter = typeof LanguageClientAdapter

// Lets the server read the changed files before it is asked again.
const FILES_CHANGED_DELAY_MS = 300
// A file only glanced at while clicking through files starts no tsgo.
const SHOW_DELAY_MS = 300

const noExtensions: Extension = []
let loadedAdapter: Adapter | null = null

// Loads the language client, and CodeMirror's side of it, once a server runs.
const useLanguageClientAdapter = (needed: boolean): Adapter | null => {
  const [adapter, setAdapter] = useState(loadedAdapter)
  useEffect(() => {
    if (!needed || adapter !== null) return
    void import("../adapters/language-client.ts").then((module) => {
      loadedAdapter = module
      setAdapter(module)
    })
  }, [needed, adapter])
  return adapter
}
const noServer = Atom.make(null)

const lineLink = (uri: string, line: number | undefined) =>
  line === undefined ? uri : `${uri}#L${line}`

export interface LanguageServerView {
  // The editor extensions of the server's features; none until the server answers.
  readonly extensions: Extension
  readonly notice: LanguageNotice | null
  readonly dismiss: () => void
}

// A file view mounted is on a selected tab, so it is on screen while the window is visible.
export function useLanguageServer(file: {
  readonly sessionId: string
  readonly workingFolder: string
  readonly path: string
  readonly enabled: boolean
}): LanguageServerView {
  const { sessionId, workingFolder, path } = file
  const languageId = file.enabled ? languageIdOf(path) : null
  const registry = useContext(RegistryContext)
  const viewId = useId()
  const visible = useDocumentVisible()
  const [dismissed, setDismissed] = useState(false)

  const resolved = useAtomValue(
    languageId === null
      ? noServer
      : languageServerOf(languageServerKeyOf(sessionId, workingFolder, path)),
  )
  const resolution = resolved !== null && AsyncResult.isSuccess(resolved) ? resolved.value : null
  const server = resolution?._tag === "server" ? resolution : null
  const serverId = server?.serverId
  const root = server?.root
  const connection = useAtomValue(serverId === undefined ? noServer : connectionOf(serverId))

  useEffect(() => {
    if (serverId === undefined || !visible) return
    let hide: (() => void) | null = null
    const timer = setTimeout(() => {
      hide = showLanguageServerView(registry, serverId, viewId)
    }, SHOW_DELAY_MS)
    return () => {
      clearTimeout(timer)
      hide?.()
    }
  }, [registry, serverId, viewId, visible])

  const reresolve = useAtomSet(reresolveLanguageServerAtom, { mode: "promise" })
  const lost = connection?.kind === "ended" && connection.reason === "not-found"
  useEffect(() => {
    if (serverId === undefined || !visible || !lost) return
    let cancelled = false
    void reresolve({ sessionId, path }).then(() => {
      if (!cancelled) restartLanguageServer(registry, serverId, "ended")
    })
    return () => {
      cancelled = true
    }
  }, [registry, reresolve, serverId, sessionId, path, visible, lost])

  const relay = connection?.kind === "on" ? connection.relay : null
  useEffect(() => {
    if (relay === null) return
    return registry.subscribe(folderChangesOf(sessionId, workingFolder), (result) => {
      if (AsyncResult.isSuccess(result)) relay.onDiagnosticsStale?.(FILES_CHANGED_DELAY_MS)
    })
  }, [registry, relay, sessionId, workingFolder])

  const { openLink } = useOpenFileLink(sessionId)
  const readFile = useAtomSet(readLanguageFileAtom, { mode: "promise" })
  const host = useRef({
    readFile: (uri: string) => readFile({ sessionId, workingFolder, uri }),
    open: (uri: string, line?: number) => void openLink(lineLink(uri, line)),
  })
  useEffect(() => {
    host.current = {
      readFile: (uri) => readFile({ sessionId, workingFolder, uri }),
      open: (uri, line) => void openLink(lineLink(uri, line)),
    }
  })

  const commands = useEditorCommands()

  const adapter = useLanguageClientAdapter(relay !== null)
  const handle =
    relay === null || adapter === null || root === undefined
      ? null
      : adapter.languageClientFor(relay, fileUri(root, ""))
  const uri = fileUri(workingFolder, path)
  const extensions = useMemo(
    () =>
      handle === null || languageId === null
        ? noExtensions
        : handle.extensionsFor({
            uri,
            languageId,
            commands,
            host: {
              readFile: (target) => host.current.readFile(target),
              open: (target, line) => host.current.open(target, line),
            },
          }),
    [handle, languageId, uri, commands],
  )

  const notice = resolution === null ? null : noticeOf(resolution, connection?.kind ?? null)
  return {
    extensions,
    notice: dismissed ? null : notice,
    dismiss: () => setDismissed(true),
  }
}

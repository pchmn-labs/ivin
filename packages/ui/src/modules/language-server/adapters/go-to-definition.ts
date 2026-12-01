import { LSPPlugin } from "@codemirror/lsp-client"
import type { Command } from "@codemirror/view"
import { sameUri } from "../rules/file-uri.ts"
import type { SharedWorkspace } from "./shared-workspace.ts"

interface Location {
  readonly uri: string
  readonly range: { readonly start: { readonly line: number; readonly character: number } }
}

export const goToDefinition: Command = (view) => {
  const plugin = LSPPlugin.get(view)
  if (!plugin || plugin.client.serverCapabilities?.definitionProvider === false) return false
  const { client } = plugin
  client.sync()
  void client.withMapping((mapping) =>
    client
      .request<unknown, Location | ReadonlyArray<Location> | null>("textDocument/definition", {
        textDocument: { uri: plugin.uri },
        position: plugin.toPosition(view.state.selection.main.head),
      })
      .then(
        (response) => {
          const location = Array.isArray(response) ? response[0] : response
          if (!location) return
          const { start } = location.range
          if (!sameUri(location.uri, plugin.uri)) {
            // Not `displayFile`: it waits for the target's editor to reach the server, and gives up at the top.
            ;(client.workspace as SharedWorkspace).host?.open(location.uri, start.line + 1)
            return
          }
          const pos = mapping.getMapping(plugin.uri)
            ? mapping.mapPosition(plugin.uri, start)
            : plugin.fromPosition(start, view.state.doc)
          view.dispatch({
            selection: { anchor: pos },
            scrollIntoView: true,
            userEvent: "select.definition",
          })
        },
        (error) => plugin.reportError("Find definition failed", error),
      ),
  )
  return true
}

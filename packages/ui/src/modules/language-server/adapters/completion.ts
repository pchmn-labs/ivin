import {
  autocompletion,
  insertCompletionText,
  type Completion,
  type CompletionSource,
} from "@codemirror/autocomplete"
import { LSPPlugin, type LSPClientExtension } from "@codemirror/lsp-client"
import type { Text } from "@codemirror/state"
import {
  completionBoost,
  IDENTIFIER,
  identifierBefore,
  importEdits,
  isAutoImport,
  isIdentifierCharacter,
  isTriggerCharacter,
  type LspPosition,
  type LspTextEdit,
} from "../rules/completion.ts"

interface LspCompletionItem {
  readonly label: string
  readonly kind?: number
  readonly detail?: string
  readonly labelDetails?: { readonly description?: string }
  readonly documentation?:
    | string
    | { readonly kind: "markdown" | "plaintext"; readonly value: string }
  readonly sortText?: string
  readonly filterText?: string
  readonly insertText?: string
  readonly textEdit?: { readonly newText: string; readonly range: LspTextEdit["range"] }
  readonly additionalTextEdits?: ReadonlyArray<LspTextEdit>
}

interface LspCompletionList {
  readonly items: ReadonlyArray<LspCompletionItem>
  readonly isIncomplete?: boolean
  readonly itemDefaults?: { readonly editRange?: LspTextEdit["range"] }
}

const KIND_TYPES: Readonly<Record<number, string>> = {
  2: "method",
  3: "function",
  4: "class",
  5: "property",
  6: "variable",
  7: "class",
  8: "interface",
  9: "namespace",
  10: "property",
  12: "constant",
  13: "enum",
  14: "keyword",
  20: "enum",
  21: "constant",
  22: "class",
  25: "type",
}

const resolvedItems = new WeakMap<LspCompletionItem, Promise<LspCompletionItem>>()
const settledItems = new WeakMap<LspCompletionItem, LspCompletionItem>()

const resolveItem = (plugin: LSPPlugin, item: LspCompletionItem): Promise<LspCompletionItem> => {
  const known = resolvedItems.get(item)
  if (known) return known
  const canResolve = plugin.client.serverCapabilities?.completionProvider?.resolveProvider
  const pending = canResolve
    ? plugin.client
        .request<LspCompletionItem, LspCompletionItem>("completionItem/resolve", item)
        .catch(() => {
          // A failed resolve is asked again the next time the item is selected or accepted.
          resolvedItems.delete(item)
          return item
        })
    : Promise.resolve(item)
  void pending.then((resolved) => settledItems.set(item, resolved))
  resolvedItems.set(item, pending)
  return pending
}

const card = (plugin: LSPPlugin, item: LspCompletionItem, resolved: LspCompletionItem) => {
  const dom = document.createElement("div")
  dom.className = "iv-lsp-completion-card"
  const signature = resolved.detail ?? item.detail
  if (signature) {
    const code = dom.appendChild(document.createElement("code"))
    code.className = "iv-lsp-completion-signature"
    code.textContent = signature
  }
  if (resolved.documentation) {
    const doc = dom.appendChild(document.createElement("div"))
    doc.className = "cm-lsp-documentation iv-lsp-completion-doc"
    doc.innerHTML = plugin.docToHTML(resolved.documentation)
  }
  const module = item.labelDetails?.description
  if (resolved.additionalTextEdits?.length && module) {
    const from = dom.appendChild(document.createElement("p"))
    from.className = "iv-lsp-completion-from"
    from.append("Adds the import from ")
    from.appendChild(document.createElement("code")).textContent = module
  }
  return dom
}

const offsetFinder = (plugin: LSPPlugin, doc: Text) => (position: LspPosition) => {
  const offset = plugin.fromPosition(position, doc)
  return offset >= 0 && offset <= doc.length ? offset : null
}

const completionSource: CompletionSource = async (context) => {
  const plugin = context.view && LSPPlugin.get(context.view)
  if (!plugin) return null
  if (!plugin.client.serverCapabilities) {
    // An edit during the wait asks again from the new text.
    context.addEventListener("abort", () => {}, { onDocChange: true })
    await plugin.client.initializing
    if (context.aborted || !plugin.view.hasFocus) return null
  }
  const provider = plugin.client.serverCapabilities?.completionProvider
  if (!provider) return null
  const character = context.state.sliceDoc(context.pos - 1, context.pos)
  const triggered = isTriggerCharacter(character, provider.triggerCharacters)
  if (!context.explicit && !triggered && !isIdentifierCharacter(character)) return null

  plugin.client.sync()
  const params = {
    position: plugin.toPosition(context.pos),
    textDocument: { uri: plugin.uri },
    context: triggered ? { triggerKind: 2, triggerCharacter: character } : { triggerKind: 1 },
  }
  context.addEventListener("abort", () => plugin.client.cancelRequest(params))
  const requestDoc = context.state.doc
  let answer: LspCompletionList | ReadonlyArray<LspCompletionItem> | null
  try {
    answer = await plugin.client.request("textDocument/completion", params)
  } catch {
    return null
  }
  if (!answer) return null
  const list: LspCompletionList = Array.isArray(answer)
    ? { items: answer }
    : (answer as LspCompletionList)
  const range = list.itemDefaults?.editRange ?? list.items[0]?.textEdit?.range
  const word = identifierBefore(context.state.sliceDoc(0, context.pos)).length
  const from = range ? plugin.fromPosition(range.start, requestDoc) : context.pos - word
  const offsetOf = offsetFinder(plugin, requestDoc)

  return {
    from,
    ...(!list.isIncomplete && { validFor: IDENTIFIER }),
    options: list.items.map((item): Completion => {
      const text = item.textEdit?.newText ?? item.insertText ?? item.label
      return {
        label: item.filterText ?? item.label,
        displayLabel: item.label,
        ...(item.kind && KIND_TYPES[item.kind] && { type: KIND_TYPES[item.kind]! }),
        ...(isAutoImport(item.sortText) &&
          item.labelDetails?.description && { detail: item.labelDetails.description }),
        ...(item.sortText !== undefined && { sortText: item.sortText }),
        boost: completionBoost(item.sortText),
        info: async () => card(plugin, item, await resolveItem(plugin, item)),
        apply: (view, _completion, applyFrom, applyTo) => {
          const insert = insertCompletionText(view.state, text, applyFrom, applyTo)
          const place = (resolved: LspCompletionItem) => {
            const edits = importEdits(resolved.additionalTextEdits, offsetOf, from)
            const reach = Math.max(0, ...edits.map((edit) => edit.to))
            // The imports are placed in the document the server saw, so they only land while the text above the word is the same.
            const unchanged = view.state.sliceDoc(0, reach) === requestDoc.sliceString(0, reach)
            return unchanged ? edits : []
          }
          const settled = settledItems.get(item)
          if (settled) {
            view.dispatch(insert, { changes: place(settled) })
            return
          }
          view.dispatch(insert)
          void resolveItem(plugin, item).then((resolved) => {
            if (!view.dom.isConnected) return
            const changes = place(resolved)
            if (changes.length > 0) view.dispatch({ changes, userEvent: "input.complete" })
          })
        },
      }
    }),
  }
}

export const completion = (): LSPClientExtension => ({
  clientCapabilities: {
    textDocument: {
      completion: {
        completionItem: {
          resolveSupport: { properties: ["detail", "documentation", "additionalTextEdits"] },
          labelDetailsSupport: true,
        },
      },
    },
  },
  editorExtension: [
    autocompletion({
      override: [completionSource],
      positionInfo: () => ({ class: "iv-lsp-completion-info" }),
    }),
  ],
})

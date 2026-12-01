import { LSPClient } from "@codemirror/lsp-client"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, test, vi } from "vitest"
import { goToDefinition } from "./go-to-definition.ts"
import { SharedWorkspace } from "./shared-workspace.ts"

const uri = "file:///p/a.ts"
const views: Array<EditorView> = []
afterEach(() => {
  for (const view of views.splice(0)) view.destroy()
})

const editorAnswering = async (definition: object) => {
  let deliver: (message: string) => void = () => {}
  const answer = (id: number, result: unknown) =>
    queueMicrotask(() => deliver(JSON.stringify({ jsonrpc: "2.0", id, result })))
  const client = new LSPClient({ workspace: (owner) => new SharedWorkspace(owner) })
  client.connect({
    send: (message) => {
      const json = JSON.parse(message)
      if (json.method === "initialize")
        answer(json.id, { capabilities: { textDocumentSync: 1, definitionProvider: true } })
      if (json.method === "textDocument/definition") answer(json.id, definition)
    },
    subscribe: (handler) => void (deliver = handler),
    unsubscribe: () => {},
  })
  await client.initializing
  const open = vi.fn()
  ;(client.workspace as SharedWorkspace).host = { readFile: async () => null, open }
  const view = new EditorView({
    doc: "const a = 1\nconst b = a\n",
    parent: document.body,
    extensions: [client.plugin(uri, "typescript")],
  })
  views.push(view)
  return { view, open }
}

test("a definition in another file opens that file at the definition's line", async () => {
  const { view, open } = await editorAnswering({
    uri: "file:///p/b.ts",
    range: { start: { line: 41, character: 2 }, end: { line: 41, character: 5 } },
  })

  expect(goToDefinition(view)).toBe(true)

  await expect.poll(() => open.mock.calls).toEqual([["file:///p/b.ts", 42]])
})

test("a definition in the same file moves the cursor to it", async () => {
  const { view, open } = await editorAnswering([
    { uri, range: { start: { line: 1, character: 6 }, end: { line: 1, character: 7 } } },
  ])

  goToDefinition(view)

  await expect.poll(() => view.state.selection.main.head).toBe(18)
  expect(open).not.toHaveBeenCalled()
})

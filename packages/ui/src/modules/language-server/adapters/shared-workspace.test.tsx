import { LSPClient } from "@codemirror/lsp-client"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, test } from "vitest"
import { SharedWorkspace } from "./shared-workspace.ts"

const uri = "file:///p/a.ts"
const views: Array<EditorView> = []
afterEach(() => {
  for (const view of views.splice(0)) view.destroy()
})

const connected = async () => {
  const sent: Array<{ method?: string; params?: any }> = []
  let deliver: (message: string) => void = () => {}
  const client = new LSPClient({ workspace: (owner) => new SharedWorkspace(owner) })
  client.connect({
    send: (message) => {
      const json = JSON.parse(message)
      sent.push(json)
      if (json.method === "initialize") {
        const result = { capabilities: { textDocumentSync: 1 } }
        queueMicrotask(() => deliver(JSON.stringify({ jsonrpc: "2.0", id: json.id, result })))
      }
    },
    subscribe: (handler) => void (deliver = handler),
    unsubscribe: () => {},
  })
  await client.initializing
  const open = (doc: string) => {
    const view = new EditorView({
      doc,
      parent: document.body,
      extensions: [client.plugin(uri, "typescript")],
    })
    views.push(view)
    return view
  }
  const methods = (name: string) => sent.filter((message) => message.method === name)
  return { client, open, methods }
}

const type = (view: EditorView, text: string) =>
  view.dispatch({ changes: { from: view.state.doc.length, insert: text } })

test("a file open in two editors is opened on the server once", async () => {
  const { open, methods } = await connected()
  open("one")
  open("one")
  await expect.poll(() => methods("textDocument/didOpen").length).toBe(1)
})

test("only the first editor of a file feeds the server", async () => {
  const { client, open, methods } = await connected()
  const first = open("one")
  const second = open("one")

  type(second, " second")
  client.sync()
  expect(methods("textDocument/didChange")).toHaveLength(0)

  type(first, " first")
  client.sync()
  await expect
    .poll(() => methods("textDocument/didChange").map((m) => m.params.contentChanges))
    .toEqual([[{ text: "one first" }]])
})

test("when the first editor closes, the next one's text becomes the server's copy", async () => {
  const { open, methods } = await connected()
  const first = open("one")
  const second = open("one")
  type(second, " second")

  first.destroy()

  await expect
    .poll(() => methods("textDocument/didChange").map((m) => m.params.contentChanges))
    .toEqual([[{ text: "one second" }]])
  expect(methods("textDocument/didClose")).toHaveLength(0)
})

test("the server closes the file when its last editor closes", async () => {
  const { open, methods } = await connected()
  const first = open("one")
  const second = open("one")
  first.destroy()
  second.destroy()
  await expect.poll(() => methods("textDocument/didClose").length).toBe(1)
})

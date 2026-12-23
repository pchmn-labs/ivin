import { RegistryProvider } from "@effect/atom-react"
import type { LanguageServerResolution } from "@ivin/contracts/language-server"
import { SessionRpcs } from "@ivin/contracts/session"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { fakeKeybindingSlice } from "../../../core/fake-server/keybinding.ts"
import { fakeLanguageServerSlice } from "../../../core/fake-server/language-server.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { FileView } from "../../file/ui/file-view.tsx"

const makeLspServer = () => {
  const session = fakeSessionSlice()
  return composeFakeServer(
    fakeProjectSlice(),
    session,
    fakeFileSlice({ sessions: session.sessions }),
    fakeLanguageServerSlice(),
    fakeKeybindingSlice(),
    fakeSettingSlice(),
  )
}
type LspServer = ReturnType<typeof makeLspServer>

const mount = async (
  path: string,
  resolution?: LanguageServerResolution,
  before?: (s: LspServer) => void,
  text = "const a: number = 'x'\n",
) => {
  const server = makeLspServer()
  server.openProject("/p")
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  const absolute = path.startsWith("/") ? path : `${session.workingFolder}/${path}`
  server.files.set(absolute, { kind: "text", text })
  if (resolution) server.languageServer.resolutions.set(path, resolution)
  before?.(server)
  const screen = await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ display: "flex", height: 300 }}>
        <FileView sessionId={session.id} workingFolder={session.workingFolder} path={path} />
      </div>
    </RegistryProvider>,
  )
  return { server, screen }
}

const tsServer = { _tag: "server", serverId: "s1", root: "/p", bundledVersion: null } as const

// Answers the way tsgo does: it pulls diagnostics and publishes none.
const answerLikeTsgo = (server: LspServer) => {
  const { languageServer } = server
  languageServer.onSend = (data) => {
    const message = JSON.parse(data)
    const answer = (result: unknown) =>
      languageServer.emit({
        _tag: "message",
        data: JSON.stringify({ jsonrpc: "2.0", id: message.id, result }),
      })
    if (message.method === "initialize") {
      answer({ capabilities: { textDocumentSync: 1, diagnosticProvider: {}, hoverProvider: true } })
    } else if (message.method === "textDocument/diagnostic") {
      answer({
        kind: "full",
        items: [
          {
            range: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } },
            severity: 1,
            message: "Type 'string' is not assignable to type 'number'.",
          },
          {
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } },
            severity: 4,
            message: "'const' is never used",
            tags: [1],
          },
        ],
      })
    }
  }
}

test("a TypeScript file underlines the errors the server pulls and fades the unused code", async () => {
  const { server } = await mount("a.ts", tsServer, answerLikeTsgo)

  await vi.waitFor(() => expect(document.querySelector(".cm-lintRange-error")).not.toBeNull())
  expect(document.querySelector(".cm-lintRange-error")?.textContent).toBe("a")
  expect(document.querySelector(".iv-lsp-unused")?.textContent).toBe("const")
  expect(server.languageServer.sent.map((data) => JSON.parse(data).method)).toContain(
    "textDocument/didOpen",
  )
})

test("typing sends the edit to the server before the file is saved", async () => {
  const { server } = await mount("a.ts", tsServer, answerLikeTsgo)
  await vi.waitFor(() => expect(document.querySelector(".cm-lintRange-error")).not.toBeNull())

  await page.getByRole("textbox", { name: "a.ts" }).click()
  await page.getByRole("textbox", { name: "a.ts" }).fill("let b = 1\n")

  await vi.waitFor(() =>
    expect(
      server.languageServer.sent
        .map((data) => JSON.parse(data))
        .some(
          (message) =>
            message.method === "textDocument/didChange" &&
            message.params.contentChanges[0].text.includes("let b = 1"),
        ),
    ).toBe(true),
  )
  expect(server.callsOf("file.writeFile")).toBe(0)
})

test("the server is told when the file view is on screen and when it is not", async () => {
  const { server, screen } = await mount("a.ts", tsServer, answerLikeTsgo)
  await vi.waitFor(() => expect(server.languageServer.shows).toMatchObject([{ shown: true }]))

  await screen.unmount()

  await vi.waitFor(() =>
    expect(server.languageServer.shows).toMatchObject([{ shown: true }, { shown: false }]),
  )
})

test("a file view closed within a moment of opening starts no server", async () => {
  const { server, screen } = await mount("a.ts", tsServer, answerLikeTsgo)
  await vi.waitFor(() => expect(server.callsOf("languageServer.resolve")).toBe(1))
  await new Promise((resolve) => setTimeout(resolve, 50))

  await screen.unmount()
  await new Promise((resolve) => setTimeout(resolve, 500))

  expect(server.callsOf("languageServer.messages")).toBe(0)
  expect(server.languageServer.shows).toEqual([])
})

test("a file the language server does not serve is not resolved", async () => {
  const { server } = await mount("a.json")
  await expect.element(page.getByRole("textbox", { name: "a.json" })).toBeVisible()
  expect(server.callsOf("languageServer.resolve")).toBe(0)
})

test("a file outside the working folder, which is read only, is not resolved", async () => {
  const { server } = await mount("/elsewhere/a.ts")
  await expect.element(page.getByRole("textbox", { name: "a.ts" })).toBeVisible()
  expect(server.callsOf("languageServer.resolve")).toBe(0)
})

test("a repository served by ivin's TypeScript says which version, and Hide dismisses it", async () => {
  await mount("a.ts", { ...tsServer, bundledVersion: "7.0.2" }, answerLikeTsgo)
  const notice = page.getByRole("status")
  await expect.element(notice.getByText("7.0.2")).toBeVisible()
  await expect.element(notice.getByText(/no TypeScript found in the project/)).toBeVisible()

  await page.getByRole("button", { name: "Hide" }).click()

  await expect.element(notice).not.toBeInTheDocument()
})

test("a project that is not trusted gets no message", async () => {
  const { server } = await mount("a.ts", { _tag: "unavailable", reason: "untrusted" })
  await vi.waitFor(() => expect(server.callsOf("languageServer.resolve")).toBe(1))
  await expect.element(page.getByRole("textbox", { name: "a.ts" })).toBeVisible()
  expect(page.getByRole("status").query()).toBeNull()
})

test("a server that gave up says it stopped", async () => {
  await mount("a.ts", tsServer, (server) => {
    answerLikeTsgo(server)
    const { languageServer } = server
    languageServer.onSend = () => languageServer.emit({ _tag: "gave-up" })
  })
  await expect.element(page.getByRole("status").getByText("stopped")).toBeVisible()
})

test("a server that refuses initialize says it did not start", async () => {
  await mount("a.ts", tsServer, (fake) => {
    const { languageServer } = fake
    languageServer.onSend = (data) => {
      const message = JSON.parse(data)
      if (message.method !== "initialize") return
      languageServer.emit({
        _tag: "message",
        data: JSON.stringify({
          jsonrpc: "2.0",
          id: message.id,
          error: { code: -32600, message: "InvalidRequest" },
        }),
      })
    }
  })
  await expect.element(page.getByRole("status").getByText(/did not start/)).toBeVisible()
})

test("a server the process forgot is resolved again, then connected to", async () => {
  const { server } = await mount("a.ts", tsServer, (fake) => {
    answerLikeTsgo(fake)
    fake.languageServer.unknown = true
  })
  await vi.waitFor(() => expect(server.callsOf("languageServer.resolve")).toBe(2), {
    timeout: 4000,
  })

  server.languageServer.unknown = false

  await vi.waitFor(
    () =>
      expect(server.languageServer.sent.map((data) => JSON.parse(data).method)).toContain(
        "initialize",
      ),
    { timeout: 4000 },
  )
})

test("files changed on disk make the client ask for the errors again", async () => {
  const { server } = await mount("a.ts", tsServer, answerLikeTsgo)
  const pulls = () =>
    server.languageServer.sent.filter(
      (data) => JSON.parse(data).method === "textDocument/diagnostic",
    ).length
  await vi.waitFor(() => expect(pulls()).toBeGreaterThan(0))
  const before = pulls()

  const [session] = [...server.sessions.values()]
  server.changeOnDisk(session!.workingFolder, ["b.ts"])

  await vi.waitFor(() => expect(pulls()).toBeGreaterThan(before))
})

const lspAnswers = (
  server: LspServer,
  answers: Readonly<Record<string, (params: any) => unknown>>,
) => {
  const { languageServer } = server
  languageServer.onSend = (data) => {
    const message = JSON.parse(data)
    if (message.id === undefined) return
    const result =
      message.method === "initialize"
        ? {
            capabilities: {
              textDocumentSync: 1,
              completionProvider: { resolveProvider: true, triggerCharacters: [".", " "] },
              signatureHelpProvider: { triggerCharacters: ["(", ","] },
            },
          }
        : answers[message.method]?.(message.params)
    languageServer.emit({
      _tag: "message",
      data: JSON.stringify({ jsonrpc: "2.0", id: message.id, result: result ?? null }),
    })
  }
}

const documentText = () => document.querySelector(".cm-content")?.textContent ?? ""

// A key typed before the editor has the client sends no request, so its popup never comes.
const fileOpened = (server: LspServer) =>
  vi.waitFor(() =>
    expect(server.languageServer.sent.map((data) => JSON.parse(data).method)).toContain(
      "textDocument/didOpen",
    ),
  )

test("accepting a symbol another file exports adds its import, and a space asks nothing", async () => {
  const { server } = await mount(
    "a.ts",
    tsServer,
    (fake) =>
      lspAnswers(fake, {
        "textDocument/completion": () => ({
          isIncomplete: false,
          items: [
            {
              label: "useThing",
              kind: 3,
              sortText: "16",
              labelDetails: { description: "./thing" },
            },
          ],
        }),
        "completionItem/resolve": (item) => ({
          ...item,
          detail: "function useThing(): void",
          additionalTextEdits: [
            {
              range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
              newText: 'import { useThing } from "./thing"\n',
            },
          ],
        }),
      }),
    "\n",
  )
  await fileOpened(server)
  await page.getByRole("textbox", { name: "a.ts" }).click()
  await userEvent.keyboard("useT")

  await vi.waitFor(() => expect(document.querySelector(".cm-tooltip-autocomplete")).not.toBeNull())
  await vi.waitFor(() =>
    expect(document.querySelector(".iv-lsp-completion-signature")?.textContent).toBe(
      "function useThing(): void",
    ),
  )
  await page.getByRole("option", { name: /useThing/ }).click()

  await vi.waitFor(() => expect(documentText()).toContain('import { useThing } from "./thing"'))
  expect(documentText()).toContain("useThing")
  const completions = () =>
    server.languageServer.sent.filter(
      (data) => JSON.parse(data).method === "textDocument/completion",
    ).length
  const before = completions()
  // The next letter asks again, so a request for the space would show up first.
  await userEvent.keyboard(" x")
  await vi.waitFor(() => expect(completions()).toBe(before + 1))
})

// Types `useT` in an editor whose server has not answered `initialize` yet.
const typeWhileServerStarts = async () => {
  let startServer = () => {}
  const { server } = await mount(
    "a.ts",
    tsServer,
    (fake) => {
      lspAnswers(fake, {
        "textDocument/completion": () => ({ items: [{ label: "useThing", kind: 3 }] }),
        "completionItem/resolve": (item) => item,
      })
      const answer = fake.languageServer.onSend!
      fake.languageServer.onSend = (data) => {
        if (JSON.parse(data).method === "initialize") startServer = () => answer(data)
        else answer(data)
      }
    },
    "",
  )
  const editor = page.getByRole("textbox", { name: "a.ts" })
  await expect.element(editor).toHaveAttribute("aria-autocomplete", "list")
  await editor.click()
  await userEvent.keyboard("useT")
  // Longer than the editor waits after a letter before it asks for completions.
  await new Promise((resolve) => setTimeout(resolve, 300))
  return { server, startServer: () => startServer() }
}

test("a word typed while the server starts gets its completions once the server is ready", async () => {
  const { server, startServer } = await typeWhileServerStarts()

  startServer()

  await expect.element(page.getByRole("option", { name: /useThing/ })).toBeVisible()
  const asked = server.languageServer.sent
    .map((data) => JSON.parse(data))
    .filter((message) => message.method === "textDocument/completion")
  expect(asked.map((message) => message.params.position)).toEqual([{ line: 0, character: 4 }])
})

test("a word typed while the server starts opens no menu once the user has left the editor", async () => {
  const { server, startServer } = await typeWhileServerStarts()
  ;(document.activeElement as HTMLElement).blur()

  startServer()

  await fileOpened(server)
  await new Promise((resolve) => setTimeout(resolve, 300))
  expect(document.querySelector(".cm-tooltip-autocomplete")).toBeNull()
})

test("typing ( shows the call's signature, a comma moves to the next parameter, and the arrows go through the overloads", async () => {
  const { server } = await mount(
    "a.ts",
    tsServer,
    (fake) =>
      lspAnswers(fake, {
        "textDocument/signatureHelp": (params) => ({
          signatures: [
            {
              label: "f(a: string, b: number): void",
              parameters: [{ label: [2, 11] }, { label: [13, 22] }],
            },
            { label: "f(a: string): void", parameters: [{ label: [2, 11] }] },
          ],
          activeSignature: 0,
          activeParameter: params.context?.triggerCharacter === "," ? 1 : 0,
        }),
      }),
    "\n",
  )
  await fileOpened(server)
  await page.getByRole("textbox", { name: "a.ts" }).click()
  await userEvent.keyboard("f(")

  await vi.waitFor(() =>
    expect(document.querySelector(".cm-lsp-signature-num")?.textContent).toBe("1/2"),
  )
  expect(document.querySelector(".cm-lsp-active-parameter")?.textContent).toBe("a: string")

  await userEvent.keyboard("'x',")
  await vi.waitFor(() =>
    expect(document.querySelector(".cm-lsp-active-parameter")?.textContent).toBe("b: number"),
  )

  await userEvent.keyboard("{ArrowDown}")

  await vi.waitFor(() =>
    expect(document.querySelector(".cm-lsp-signature-num")?.textContent).toBe("2/2"),
  )
})

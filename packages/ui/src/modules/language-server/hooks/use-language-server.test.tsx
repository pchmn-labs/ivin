import { RegistryProvider } from "@effect/atom-react"
import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer, type FakeServer } from "../../../core/fake-server-client.ts"
import { ServerClient, serverClientLayerAtom } from "../../../core/server-client.ts"
import { FileView } from "../../file/ui/file-view.tsx"

type Resolution = Parameters<FakeServer["languageServer"]["resolutions"]["set"]>[1]

const mount = async (path: string, resolution?: Resolution, before?: (s: FakeServer) => void) => {
  const server = makeFakeServer()
  server.openProject("/p")
  const session = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* ServerClient)["session.create"]({ projectPath: "/p" })
    }).pipe(Effect.provide(server.layer)),
  )
  const absolute = path.startsWith("/") ? path : `${session.workingFolder}/${path}`
  server.files.set(absolute, { kind: "text", text: "const a: number = 'x'\n" })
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

const tsServer = { _tag: "server", serverId: "s1", root: "/p" } as const

// Answers the way tsgo does: it pulls diagnostics and publishes none.
const answerLikeTsgo = (server: FakeServer) => {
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

test("a repository without TypeScript 7 says so once, and Hide dismisses it", async () => {
  await mount("a.ts", { _tag: "unavailable", reason: "needs-typescript-7" })
  const notice = page.getByRole("status")
  await expect.element(notice.getByText(/needs TypeScript 7/)).toBeVisible()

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

test("a server that refuses initialize says it did not start, and Retry connects again", async () => {
  const { server } = await mount("a.ts", tsServer, (fake) => {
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
  answerLikeTsgo(server)

  await page.getByRole("button", { name: "Retry" }).click()

  await expect.element(page.getByRole("status")).not.toBeInTheDocument()
  expect(server.callsOf("languageServer.messages")).toBe(2)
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

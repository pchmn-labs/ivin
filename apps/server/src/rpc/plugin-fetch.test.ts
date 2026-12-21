import { Effect, Stream } from "effect"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, expect, test } from "vitest"
import { encodeFetchRequest } from "@ivin/state/plugin-fetch-wire"
import { packageJson, tempDir, withServer, writePlugin } from "./plugin-test-server.ts"

const servers: Server[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

// A loopback server that answers `answer` and records each path it was asked for.
const listen = async (answer: (path: string, port: number) => [number, Record<string, string>]) => {
  const paths: string[] = []
  const server = createServer((request, response) => {
    paths.push(request.url ?? "")
    const [status, headers] = answer(request.url ?? "", port)
    response.writeHead(status, headers).end(status === 200 ? `hi from ${request.url}` : "")
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const port = (server.address() as AddressInfo).port
  return { port, paths }
}

const uiPlugin = (home: string, id: string, fetch: string[]) =>
  writePlugin(home, id, {
    "package.json": packageJson({ id, ui: "src/ui.tsx", permissions: { fetch } }),
    "src/ui.tsx": "export const activate = () => {}",
  })

test("a UI half's ctx.fetch reaches a declared host, and is refused before any request for another, also after a redirect", async () => {
  const other = await listen(() => [200, {}])
  const declared = await listen((path) =>
    path === "/away" ? [302, { location: `http://localhost:${other.port}/stolen` }] : [200, {}],
  )
  const home = tempDir("home")
  uiPlugin(home, "getter", ["127.0.0.1"])
  uiPlugin(home, "bare", [])

  const result = await withServer(home, (client) =>
    Effect.gen(function* () {
      // The server knows a UI half's permissions once it sent the half to the window.
      yield* client["plugin.list"]().pipe(Stream.take(2), Stream.runDrain)
      const fetch = (id: string, path: string) =>
        Effect.promise(() => encodeFetchRequest(`http://127.0.0.1:${declared.port}${path}`)).pipe(
          Effect.flatMap((request) => client["plugin.fetch"]({ id, request })),
        )
      return {
        ok: yield* fetch("getter", "/hello"),
        undeclared: yield* Effect.flip(fetch("bare", "/secret")),
        redirected: yield* Effect.flip(fetch("getter", "/away")),
        log: yield* client["plugin.readLog"]({ id: "bare" }),
      }
    }),
  )

  expect(result.ok).toMatchObject({ status: 200, body: btoa("hi from /hello") })
  expect(result.undeclared.reason).toContain("fetch: 127.0.0.1")
  expect(result.redirected.reason).toContain("fetch: localhost")
  expect(declared.paths).toEqual(["/hello", "/away"])
  expect(other.paths).toEqual([])
  expect(result.log).toEqual([expect.stringContaining("fetch: 127.0.0.1")])
})

test("ctx.fetch refuses a request body or a response body over its limit, a streamed one as soon as it passes, but not a HEAD answer", async () => {
  const mb = 1024 * 1024
  let streamed = 0
  const server = createServer((request, response) => {
    request.resume()
    if (request.url === "/declared") {
      response.writeHead(200, { "content-length": String(30 * mb) })
      response.flushHeaders()
      return
    }
    response.writeHead(200)
    const write = () => {
      while (streamed < 1000) {
        streamed++
        if (!response.write(Buffer.alloc(mb))) return void response.once("drain", write)
      }
      response.end()
    }
    write()
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const port = (server.address() as AddressInfo).port
  const home = tempDir("home")
  uiPlugin(home, "getter", ["127.0.0.1"])

  const result = await withServer(home, (client) =>
    Effect.gen(function* () {
      yield* client["plugin.list"]().pipe(Stream.take(1), Stream.runDrain)
      const send = (path: string, init?: RequestInit) =>
        Effect.promise(() => encodeFetchRequest(`http://127.0.0.1:${port}${path}`, init)).pipe(
          Effect.flatMap((request) => client["plugin.fetch"]({ id: "getter", request })),
        )
      const fetch = (path: string, init?: RequestInit) => Effect.flip(send(path, init))
      return {
        head: yield* send("/declared", { method: "HEAD" }),
        declared: yield* fetch("/declared"),
        streamed: yield* fetch("/streamed"),
        request: yield* fetch("/declared", { method: "POST", body: Buffer.alloc(11 * mb) }),
      }
    }),
  )

  expect(result.head.status).toBe(200)
  expect(result.declared.reason).toBe("The response is larger than 25 MB.")
  expect(result.streamed.reason).toBe("The response is larger than 25 MB.")
  expect(result.request.reason).toBe("The request is larger than 10 MB.")
  expect(streamed).toBeLessThan(1000)
}, 10_000)

import type { PluginFetchRequest } from "@ivin/contracts/plugin-fetch"
import { decodeFetchRequest, encodeFetchResponse } from "@ivin/state/plugin-fetch-wire"
import { Duration, Effect } from "effect"
import type { Permissions } from "../rules/permissions.ts"
import { checkPluginCall } from "./check-plugin-call.ts"
import { PluginCallFailed } from "./plugin-services.ts"

const FETCH_LIMIT = Duration.seconds(60)
const MAX_REDIRECTS = 20
const MAX_REQUEST_BYTES = 10 * 1024 * 1024
const MAX_RESPONSE_BYTES = 25 * 1024 * 1024
const REDIRECTS = [301, 302, 303, 307, 308]

const megabytes = (bytes: number) => `${bytes / 1024 / 1024} MB`

const base64Bytes = (text: string) =>
  (text.length / 4) * 3 - (text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0)

const tooLarge = (what: "request" | "response", limit: number) =>
  new PluginCallFailed({ reason: `The ${what} is larger than ${megabytes(limit)}.` })

const readBounded = (response: Response, limit: number) =>
  Effect.tryPromise({
    try: async () => {
      const declared = Number(response.headers.get("content-length"))
      // A HEAD answer declares the length of a body it does not send.
      if (declared > limit && response.body !== null) {
        await response.body?.cancel()
        throw tooLarge("response", limit)
      }
      const chunks: Uint8Array[] = []
      let size = 0
      for await (const chunk of response.body ?? []) {
        size += chunk.length
        // Leaving the loop cancels the stream, so the rest is never downloaded.
        if (size > limit) throw tooLarge("response", limit)
        chunks.push(chunk)
      }
      return Buffer.concat(chunks, size)
    },
    catch: (error) => (error instanceof PluginCallFailed ? error : failed(error)),
  })

const failed = (error: unknown) =>
  new PluginCallFailed({ reason: error instanceof Error ? error.message : String(error) })

export const fetchForPlugin = (id: string, permissions: Permissions, request: PluginFetchRequest) =>
  fetchWithRedirects(id, permissions, request).pipe(
    Effect.timeoutOrElse({
      duration: FETCH_LIMIT,
      orElse: () => Effect.fail(new PluginCallFailed({ reason: "It took more than 60 s." })),
    }),
  )

const fetchWithRedirects = (id: string, permissions: Permissions, request: PluginFetchRequest) =>
  Effect.gen(function* () {
    if (request.body !== null && base64Bytes(request.body) > MAX_REQUEST_BYTES)
      return yield* tooLarge("request", MAX_REQUEST_BYTES)
    let { url, method, headers, body } = decodeFetchRequest(request)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      yield* checkPluginCall(id, permissions, { member: "fetch", url })
      const response = yield* Effect.tryPromise({
        try: (signal) =>
          fetch(url, {
            method,
            headers: headers.map(([name, value]) => [name, value]),
            body,
            // Each hop's host is checked before its request leaves.
            redirect: "manual",
            signal,
          }),
        catch: failed,
      })
      const location = response.headers.get("location")
      if (!REDIRECTS.includes(response.status) || location === null) {
        const bytes = yield* readBounded(response, MAX_RESPONSE_BYTES)
        return encodeFetchResponse(url, response, bytes)
      }
      void response.body?.cancel()
      const next = new URL(location, url)
      // As a browser does: credentials stay with their origin.
      if (next.origin !== new URL(url).origin) {
        headers = headers.filter(([name]) => !["authorization", "cookie"].includes(name))
      }
      if (response.status === 303 || (response.status <= 302 && method === "POST")) {
        method = "GET"
        body = null
        headers = headers.filter(([name]) => !name.startsWith("content-"))
      }
      url = next.href
    }
    return yield* new PluginCallFailed({ reason: `More than ${MAX_REDIRECTS} redirects.` })
  })

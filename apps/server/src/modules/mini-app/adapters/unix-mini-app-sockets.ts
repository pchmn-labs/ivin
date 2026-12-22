import { randomBytes } from "node:crypto"
import { readdirSync, rmSync } from "node:fs"
import { chmod, mkdir, unlink } from "node:fs/promises"
import { createServer, type Socket } from "node:net"
import { tmpdir, userInfo } from "node:os"
import { join } from "node:path"
import { type Cause, Effect, Layer, Queue, Stream } from "effect"
import { socketFolderFor } from "../rules/socket-path.ts"
import {
  type MiniAppConnection,
  MiniAppSocketFailed,
  MiniAppSockets,
} from "../usecases/mini-app-sockets.ts"

// A longer line closes the connection.
const MAX_LINE = 1024 * 1024
// A reader that lets this much pile up is not reading: its connection closes.
const MAX_UNSENT = 8 * 1024 * 1024

const connectionOf = (socket: Socket): MiniAppConnection => {
  const lines = Effect.runSync(Queue.unbounded<string, Cause.Done>())
  let buffered = ""
  socket.setEncoding("utf8")
  socket.on("data", (chunk: string) => {
    buffered += chunk
    let end = buffered.indexOf("\n")
    while (end !== -1) {
      const line = buffered.slice(0, end)
      buffered = buffered.slice(end + 1)
      if (line.length > MAX_LINE) return socket.destroy()
      if (line.trim() !== "") Queue.offerUnsafe(lines, line)
      end = buffered.indexOf("\n")
    }
    if (buffered.length > MAX_LINE) socket.destroy()
  })
  // A mini-app that vanishes mid-write must not crash the server.
  socket.on("error", () => socket.destroy())
  socket.once("close", () => Queue.endUnsafe(lines))
  return {
    lines: Stream.fromQueue(lines),
    write: (line) => {
      if (socket.destroyed) return
      if (socket.writableLength > MAX_UNSENT) return socket.destroy()
      socket.write(line)
    },
    close: () => void socket.end(),
  }
}

export const layerUnixMiniAppSockets = (ivinHome: string) => {
  const uid = userInfo().uid
  const candidates = [
    join(ivinHome, "run", "apps"),
    join(tmpdir(), `ivin-apps-${uid}`),
    `/tmp/ivin-apps-${uid}`,
  ]
  // Left by a server that crashed; only this ivin home's server uses its folder.
  try {
    for (const name of readdirSync(candidates[0]!)) {
      if (name.endsWith(".sock")) rmSync(join(candidates[0]!, name), { force: true })
    }
  } catch {
    // No folder yet.
  }
  return Layer.succeed(MiniAppSockets)({
    listen: (serve) =>
      Effect.gen(function* () {
        const name = `${randomBytes(6).toString("hex")}.sock`
        const folder = socketFolderFor(candidates, name)
        if (folder === null) {
          return yield* new MiniAppSocketFailed({
            message: "No folder gives a socket path short enough for the OS.",
          })
        }
        const path = join(folder, name)
        const run = Effect.runForkWith(yield* Effect.context<never>())
        const sockets = new Set<Socket>()
        const server = createServer((socket) => {
          sockets.add(socket)
          socket.once("close", () => sockets.delete(socket))
          run(serve(connectionOf(socket)))
        })
        yield* Effect.acquireRelease(
          Effect.tryPromise({
            try: async () => {
              await mkdir(folder, { recursive: true, mode: 0o700 })
              // Connecting needs the folder's permission, so no other user gets in.
              await chmod(folder, 0o700)
              await unlink(path).catch(() => undefined)
              await new Promise<void>((resolve, reject) => {
                server.once("error", reject)
                server.listen(path, () => {
                  server.off("error", reject)
                  // An accept that fails, such as with no file descriptor left, must not crash the server.
                  server.on("error", () => undefined)
                  resolve()
                })
              })
              await chmod(path, 0o600).catch(async (error: unknown) => {
                // A failed acquisition runs no release: close what listens here.
                await new Promise((resolve) => server.close(resolve))
                await unlink(path).catch(() => undefined)
                throw error
              })
            },
            catch: (cause) => new MiniAppSocketFailed({ message: String(cause) }),
          }),
          () =>
            Effect.promise(async () => {
              for (const socket of sockets) socket.destroy()
              await new Promise((resolve) => server.close(resolve))
              await unlink(path).catch(() => undefined)
            }),
        )
        return { path }
      }),
  })
}

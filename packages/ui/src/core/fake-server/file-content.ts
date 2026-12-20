import { Effect } from "effect"
import {
  FileChangedOnDisk,
  FileNotRead,
  FileNotWritten,
  type FileContent,
} from "@ivin/contracts/file"
import { SessionNotFound, type WorkingFolderDeleted } from "@ivin/contracts/session"
import type { FakeState, RpcHandlers } from "./state.ts"

export const fileContentHandlers = (state: FakeState) => {
  const store = state.file
  const { sessions } = state
  const { files, rootOf } = store
  return {
    "file.readFile": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      Effect.promise(() => store.holdRead ?? Promise.resolve()).pipe(
        Effect.andThen(
          (): Effect.Effect<FileContent, SessionNotFound | WorkingFolderDeleted | FileNotRead> => {
            store.holdRead = null
            const session = sessions.get(sessionId)
            if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
            const file = files.get(`${rootOf(session, folder)}/${path}`)
            if (file === undefined)
              return Effect.fail(new FileNotRead({ sessionId, path, reason: "missing" }))
            if (file === "unreadable")
              return Effect.fail(new FileNotRead({ sessionId, path, reason: "unreadable" }))
            return Effect.succeed(file.kind === "text" ? { ...file, version: file.text } : file)
          },
        ),
      ),
    "file.readOutsideFile": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend((): Effect.Effect<FileContent, SessionNotFound | FileNotRead> => {
        if (!sessions.has(sessionId)) return Effect.fail(new SessionNotFound({ sessionId }))
        const file = path.startsWith("/") ? files.get(path) : undefined
        if (file === undefined)
          return Effect.fail(new FileNotRead({ sessionId, path, reason: "missing" }))
        if (file === "unreadable")
          return Effect.fail(new FileNotRead({ sessionId, path, reason: "unreadable" }))
        return Effect.succeed(file.kind === "text" ? { ...file, version: file.text } : file)
      }),
    "file.writeFile": ({
      sessionId,
      folder,
      path,
      text,
      expectedVersion,
    }: {
      sessionId: string
      folder?: string
      path: string
      text: string
      expectedVersion: string | null
    }) =>
      Effect.suspend(
        (): Effect.Effect<
          { version: string },
          SessionNotFound | FileChangedOnDisk | FileNotWritten
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          const at = `${rootOf(session, folder)}/${path}`
          const file = files.get(at)
          const onDisk = file !== undefined && file !== "unreadable" && file.kind === "text"
          if (expectedVersion !== null && (!onDisk || file.text !== expectedVersion))
            return Effect.fail(new FileChangedOnDisk({ sessionId, path }))
          if (state.fake.unwritable)
            return Effect.fail(new FileNotWritten({ sessionId, path, reason: "unwritable" }))
          files.set(at, { kind: "text", text })
          return Effect.succeed({ version: text })
        },
      ),
  } satisfies Partial<RpcHandlers>
}

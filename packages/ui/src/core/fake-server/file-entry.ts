import { Effect, PubSub } from "effect"
import { EntryNotChanged } from "@ivin/contracts/file"
import { SessionNotFound } from "@ivin/contracts/session"
import type { FakeState, RpcHandlers } from "./state.ts"

export const fileEntryHandlers = (state: FakeState) => {
  const { sessions } = state
  const {
    folders,
    files,
    diskChanges,
    entryCalls,
    splitPath,
    rootOf,
    absoluteIn,
    addEntry,
    removeEntry,
    entryAt,
    carryFolders,
  } = state.file
  // Applies one entry call to `folders`, refusing what the server would.
  const changeEntry = (
    rpc: string,
    sessionId: string,
    folder: string | undefined,
    paths: ReadonlyArray<string>,
    apply: (workingFolder: string) => void,
  ): Effect.Effect<void, SessionNotFound | EntryNotChanged> =>
    Effect.suspend((): Effect.Effect<void, SessionNotFound | EntryNotChanged> => {
      entryCalls.push({ rpc, paths })
      const session = sessions.get(sessionId)
      if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
      const target = paths.at(-1) as string
      const fail = (reason: EntryNotChanged["reason"]) =>
        Effect.fail(new EntryNotChanged({ sessionId, path: target, reason }))
      if (state.fake.entryFailure !== null) return fail(state.fake.entryFailure)
      const { parent, name } = splitPath(target)
      const siblings = folders.get(absoluteIn(rootOf(session, folder), parent))
      if (siblings === undefined) return fail("missing")
      if (siblings.some((entry) => entry.name === name)) return fail("exists")
      apply(rootOf(session, folder))
      Effect.runSync(
        PubSub.publish(diskChanges, {
          workingFolder: rootOf(session, folder),
          change: { paths },
        }),
      )
      return Effect.void
    })
  return {
    "file.createFile": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      changeEntry("file.createFile", sessionId, folder, [path], (workingFolder) => {
        addEntry(workingFolder, path, { name: splitPath(path).name, kind: "file", ignored: false })
        files.set(absoluteIn(workingFolder, path), { kind: "text", text: "" })
      }),
    "file.createFolder": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      changeEntry("file.createFolder", sessionId, folder, [path], (workingFolder) => {
        addEntry(workingFolder, path, {
          name: splitPath(path).name,
          kind: "folder",
          ignored: false,
        })
        folders.set(absoluteIn(workingFolder, path), [])
      }),
    "file.moveEntry": ({
      sessionId,
      folder,
      from,
      to,
    }: {
      sessionId: string
      folder?: string
      from: string
      to: string
    }) =>
      changeEntry("file.moveEntry", sessionId, folder, [from, to], (workingFolder) => {
        const entry = entryAt(workingFolder, from)
        if (entry === undefined) return
        removeEntry(workingFolder, from)
        addEntry(workingFolder, to, { ...entry, name: splitPath(to).name })
        if (entry.kind === "folder") carryFolders(workingFolder, from, to, true)
      }),
    "file.copyEntry": ({
      sessionId,
      folder,
      from,
      to,
    }: {
      sessionId: string
      folder?: string
      from: string
      to: string
    }) =>
      changeEntry("file.copyEntry", sessionId, folder, [from, to], (workingFolder) => {
        const entry = entryAt(workingFolder, from)
        if (entry === undefined) return
        addEntry(workingFolder, to, { ...entry, name: splitPath(to).name })
        if (entry.kind === "folder") carryFolders(workingFolder, from, to, false)
      }),
  } satisfies Partial<RpcHandlers>
}

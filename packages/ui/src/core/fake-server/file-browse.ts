import { Effect, PubSub, Stream } from "effect"
import {
  FolderNotListed,
  InvalidSearchPattern,
  type BrowsableFolder,
  type FileListed,
  type FileListUnchanged,
  type ExistingPath,
  type FolderEntry,
  type TextSearchFile,
  type TextSearchProgress,
  type TextSearchQuery,
} from "@ivin/contracts/file"
import { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import type { FakeState, RpcHandlers } from "./state.ts"

export const fileBrowseHandlers = (state: FakeState) => {
  const store = state.file
  const { sessions } = state
  const { folders, files, diskChanges, listedFolders, textSearches, rootOf, filesUnder } = store
  return {
    "file.listBrowsableFolders": ({ sessionId }: { sessionId: string }) =>
      Effect.suspend((): Effect.Effect<ReadonlyArray<BrowsableFolder>, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(
          state.fake.browsableFolders ?? [
            { path: session.workingFolder, branch: session.branch ?? null },
          ],
        )
      }),
    "file.listFolder": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      Effect.suspend(
        (): Effect.Effect<
          ReadonlyArray<FolderEntry>,
          SessionNotFound | WorkingFolderDeleted | FolderNotListed
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          if (!folders.has(rootOf(session, folder)))
            return Effect.fail(new WorkingFolderDeleted({ sessionId }))
          const listed =
            path === "" ? rootOf(session, folder) : `${rootOf(session, folder)}/${path}`
          listedFolders.push(listed)
          const entries = folders.get(listed)
          return entries === undefined
            ? Effect.fail(new FolderNotListed({ sessionId, path, reason: "missing" }))
            : Effect.succeed(entries)
        },
      ),
    "file.listOutsideFolder": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend(
        (): Effect.Effect<
          { folder: string; entries: ReadonlyArray<FolderEntry> },
          SessionNotFound | FolderNotListed
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          const names: Array<string> = []
          for (const name of `${session.projectPath}/${path}`.split("/")) {
            if (name === "..") names.pop()
            else if (name !== "" && name !== ".") names.push(name)
          }
          const folder = `/${names.join("/")}`
          const entries = folders.get(folder)
          return entries === undefined
            ? Effect.fail(new FolderNotListed({ sessionId, path, reason: "missing" }))
            : Effect.succeed({ folder, entries })
        },
      ),
    // Answers a path of `files` that its folder in `folders` names, or a path of `folders`.
    "file.exists": ({
      sessionId,
      folder,
      paths,
    }: {
      sessionId: string
      folder?: string
      paths: ReadonlyArray<string>
    }) =>
      Effect.suspend((): Effect.Effect<ReadonlyArray<ExistingPath>, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const isFile = (path: string) => {
          const at = path.lastIndexOf("/")
          const parent =
            at < 0 ? rootOf(session, folder) : `${rootOf(session, folder)}/${path.slice(0, at)}`
          const name = path.slice(at + 1)
          return (
            files.has(`${rootOf(session, folder)}/${path}`) &&
            (folders.get(parent) ?? []).some((entry) => entry.name === name)
          )
        }
        const kindOf = (path: string): ExistingPath["kind"] | null =>
          isFile(path)
            ? "file"
            : folders.has(`${rootOf(session, folder)}/${path.replace(/\/$/, "")}`)
              ? "folder"
              : null
        return Effect.succeed(
          paths.flatMap((path) => {
            const kind = kindOf(path)
            return kind === null ? [] : [{ path, kind }]
          }),
        )
      }),
    "file.listFiles": ({
      sessionId,
      folder,
      generation,
    }: {
      sessionId: string
      folder?: string
      generation?: string
    }) =>
      Effect.suspend(
        (): Effect.Effect<
          FileListed | FileListUnchanged,
          SessionNotFound | WorkingFolderDeleted
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          if (!folders.has(rootOf(session, folder)))
            return Effect.fail(new WorkingFolderDeleted({ sessionId }))
          if (generation === String(store.diskChangeCount))
            return Effect.succeed({ _tag: "unchanged" })
          store.fileListings++
          return Effect.succeed({
            _tag: "listed",
            paths: filesUnder(rootOf(session, folder), ""),
            truncated: state.fake.truncatedListing,
            generation: String(store.diskChangeCount),
          })
        },
      ),
    // The lines of the `files` under the working folder that match, as git grep finds them.
    "file.searchText": ({
      sessionId,
      folder,
      query,
    }: {
      sessionId: string
      folder?: string
      query: TextSearchQuery
    }) =>
      Stream.unwrap(
        Effect.suspend(
          (): Effect.Effect<
            Stream.Stream<TextSearchProgress>,
            SessionNotFound | WorkingFolderDeleted | InvalidSearchPattern
          > => {
            textSearches.push(query)
            const session = sessions.get(sessionId)
            if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
            const root = rootOf(session, folder)
            if (!folders.has(root)) return Effect.fail(new WorkingFolderDeleted({ sessionId }))
            let pattern: RegExp
            try {
              const source = query.regex
                ? query.text
                : query.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
              pattern = new RegExp(
                query.wholeWord ? `\\b(?:${source})\\b` : source,
                query.matchCase ? "g" : "gi",
              )
            } catch {
              return Effect.fail(
                new InvalidSearchPattern({
                  sessionId,
                  gitMessage: `fatal: -e option, '${query.text}': parentheses not balanced`,
                }),
              )
            }
            const searched = new Set(filesUnder(root, ""))
            const found: Array<TextSearchFile> = []
            for (const [absolute, file] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
              const path = absolute.slice(root.length + 1)
              if (
                !absolute.startsWith(`${root}/`) ||
                typeof file === "string" ||
                file.kind !== "text"
              )
                continue
              if (!query.ignored && !searched.has(path)) continue
              const lines = file.text.split("\n").flatMap((text, index) => {
                const matches = [...text.matchAll(pattern)].map(
                  (match) => [match.index, match.index + match[0].length] as const,
                )
                return matches.length === 0 ? [] : [{ line: index + 1, text, offset: 0, matches }]
              })
              if (lines.length > 0) found.push({ path, lines })
            }
            return Effect.succeed(
              Stream.fromIterable<TextSearchProgress>([
                { kind: "files", files: found },
                { kind: "done", limited: false },
              ]),
            )
          },
        ),
      ),
    "file.watch": ({ sessionId, folder }: { sessionId: string; folder?: string }) =>
      Stream.unwrap(
        Effect.suspend(() => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          return Effect.map(PubSub.subscribe(diskChanges), (subscription) =>
            Stream.fromSubscription(subscription).pipe(
              Stream.filter(({ workingFolder }) => workingFolder === rootOf(session, folder)),
              Stream.map(({ change }) => change),
            ),
          )
        }),
      ),
  } satisfies Partial<RpcHandlers>
}

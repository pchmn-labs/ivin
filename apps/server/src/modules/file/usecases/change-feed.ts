import {
  FILE_LIST_LIMIT,
  type FileList,
  type FolderChange,
  type FolderWatchStopped,
} from "@ivin/contracts/file"
import { type Cause, Context, Effect, Exit, Fiber, Layer, Queue, Scope, Stream } from "effect"
import { type ChangeListing, Git, type GitError } from "../../worktree/usecases/git.ts"
import { isWithin } from "../../../shared/rules/folder-path.ts"
import { isSortedUnique } from "../rules/file-list.ts"
import { rememberedLists } from "../rules/remembered-lists.ts"
import { ancestorsOf, isGitStateChange, isIgnoreFile, isUnderGit } from "../rules/watched-paths.ts"
import { FolderReader } from "./folder-reader.ts"
import { FolderWatchFailed } from "./folder-watcher.ts"
import { SharedFolderWatch } from "./shared-folder-watch.ts"
import { makeSharedStreams } from "./shared-streams.ts"

const BATCH_WINDOW = "100 millis"
const BATCH_SIZE = 50_000
const ROOT_PATHS_CAPACITY = 10_000

interface Feed {
  batch: number
  // Changes after each batch that may have changed the folder's file list; unique across feeds.
  files: number
}

interface ListedFiles {
  readonly generation: number
  readonly fiber: Fiber.Fiber<ReadonlyArray<string> | null, GitError>
  // Sorted; null while the listing runs, and outside a repository.
  readonly known: { current: ReadonlyArray<string> | null }
}

// Above this, checking each path on disk costs more than listing again.
const MAX_PATHS_CHECKED = 500

interface Listed {
  readonly batch: number
  readonly fiber: Fiber.Fiber<ChangeListing | null, GitError>
}

const firstAtOrAfter = (sorted: ReadonlyArray<string>, path: string) => {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (sorted[middle]! < path) low = middle + 1
    else high = middle
  }
  return low
}

// A listed file, or a folder holding one.
const isListed = (sorted: ReadonlyArray<string>, path: string) =>
  sorted[firstAtOrAfter(sorted, path)] === path ||
  (sorted[firstAtOrAfter(sorted, `${path}/`)]?.startsWith(`${path}/`) ?? false)

export class ChangeFeed extends Context.Service<
  ChangeFeed,
  {
    // The changes in the working folder at real path `root` that git does not ignore, one feed
    // per folder shared by every reader. When a watch fails the feed says so once, then ends.
    readonly subscribe: (
      root: string,
    ) => Effect.Effect<Stream.Stream<FolderChange | FolderWatchStopped>, never, Scope.Scope>
    // `Git.listChanges`, run once per batch of the feed while it has a reader.
    readonly listChanges: (root: string) => Effect.Effect<ChangeListing | null, GitError>
    // `Git.listFiles`, run again only after a batch that created or deleted a file or changed an
    // ignore file, and shared by every reader of the batch.
    readonly listFiles: (root: string) => Effect.Effect<ReadonlyArray<string> | null, GitError>
    // The generation of the file list of `root`; null while no reader keeps its feed open.
    readonly generationOf: (root: string) => Effect.Effect<number | null>
    // `compute`'s list, run again only when `generation` differs from the one it last ran under for `key`;
    // kept until the feed of one of `roots` closes.
    readonly remember: <E, R>(
      key: string,
      generation: string | null,
      roots: ReadonlyArray<string>,
      compute: Effect.Effect<FileList, E, R>,
    ) => Effect.Effect<FileList, E, R>
    readonly forgetSession: (sessionId: string) => Effect.Effect<void>
  }
>()("ivin/server/ChangeFeed") {}

export const layerChangeFeed = Layer.effect(ChangeFeed)(
  Effect.gen(function* () {
    const git = yield* Git
    const folders = yield* SharedFolderWatch
    const reader = yield* FolderReader
    const scope = yield* Effect.scope
    // Global, so a listing of a closed feed never matches a batch of the one opened after it.
    let lastBatch = 0
    let lastFiles = 0
    const remembered = rememberedLists()
    const feedsByRoot = new Map<string, Feed>()
    const listings = new Map<string, Listed>()
    const fileListings = new Map<string, ListedFiles>()

    const watchFolderAt = (folder: string, skip?: (path: string) => boolean) =>
      folders.subscribe(folder, skip).pipe(
        Effect.tapError((error) => Effect.logWarning(`could not watch ${folder}`, error)),
        Effect.catch((error) => Effect.succeed(Stream.make<[string | FolderWatchFailed]>(error))),
      )

    const open = (root: string) =>
      Effect.gen(function* () {
        const gitDir = yield* git.gitDir(root)
        // Folders found ignored: a change under one costs no git call, and Linux never watches one
        // known before the watch opens.
        const ignoredFolders = new Set<string>()
        let listedIgnored: ReadonlySet<string> = new Set()
        // True when a folder stopped being ignored, which the watch may have left out.
        const learnIgnoredFolders = (afterIgnoreFileChange: boolean) =>
          Effect.gen(function* () {
            if (gitDir === null) return false
            const listed = yield* git.ignoredFolders(root)
            const before = afterIgnoreFileChange ? [...ignoredFolders] : [...listedIgnored]
            const lost = before.filter((name) => !listed.has(name))
            if (afterIgnoreFileChange) ignoredFolders.clear()
            else for (const name of lost) ignoredFolders.delete(name)
            for (const name of listed) ignoredFolders.add(name)
            listedIgnored = listed
            return lost.length > 0
          })
        yield* learnIgnoredFolders(false)
        const isCovered = (path: string) =>
          ancestorsOf(path).some((name) => ignoredFolders.has(name))
        const rootPaths = yield* Queue.bounded<string | FolderWatchFailed, Cause.Done>(
          ROOT_PATHS_CAPACITY,
        )
        const watchRoot = Effect.gen(function* () {
          const scope = yield* Scope.make()
          const paths = yield* watchFolderAt(root, isCovered).pipe(
            Effect.provideService(Scope.Scope, scope),
          )
          yield* Stream.runForEach(paths, (path) => Queue.offer(rootPaths, path)).pipe(
            Effect.andThen(Queue.end(rootPaths)),
            Effect.forkIn(scope),
          )
          return scope
        })
        let watching = yield* watchRoot
        yield* Effect.addFinalizer(() => Scope.close(watching, Exit.void))
        const rewatchRoot = Effect.gen(function* () {
          yield* Scope.close(watching, Exit.void)
          watching = yield* watchRoot
        })
        const raw = Stream.fromQueue(rootPaths)
        // A linked worktree keeps its HEAD and index outside the working folder.
        const gitRaw =
          gitDir === null || isWithin(root, gitDir)
            ? Stream.empty
            : (yield* watchFolderAt(gitDir)).pipe(
                Stream.map((path) => (path instanceof FolderWatchFailed ? path : `.git/${path}`)),
              )
        const feed: Feed = { batch: ++lastBatch, files: ++lastFiles }
        feedsByRoot.set(root, feed)
        const end = Effect.sync(() => {
          if (feedsByRoot.get(root) !== feed) return
          feedsByRoot.delete(root)
          listings.delete(root)
          fileListings.delete(root)
          remembered.closed(root)
        })
        yield* Effect.addFinalizer(() => end)

        const withoutIgnored = (paths: ReadonlyArray<string>) =>
          Effect.gen(function* () {
            // Outside a repository nothing is ignored, `node_modules` included.
            if (gitDir === null) return paths
            const pending = paths.filter((path) => !isCovered(path))
            if (pending.length === 0) return []
            const ignored = yield* git.ignoredNames(root, [
              ...new Set(pending.flatMap(ancestorsOf)),
            ])
            for (const path of pending)
              for (const name of ancestorsOf(path))
                if (name !== path && ignored.has(name)) ignoredFolders.add(name)
            return pending.filter((path) => !ancestorsOf(path).some((name) => ignored.has(name)))
          })

        const changesFileList = (paths: ReadonlyArray<string>) =>
          Effect.gen(function* () {
            const listed = fileListings.get(root)
            if (listed === undefined) return false
            if (paths.some((path) => isIgnoreFile(path) || isGitStateChange(path))) return true
            const known = listed.known.current
            if (known === null) return true
            const files = paths.filter((path) => !isUnderGit(path))
            if (files.length > MAX_PATHS_CHECKED) return true
            const moved = yield* Effect.forEach(
              files,
              (path) =>
                reader.realPath(`${root}/${path}`).pipe(
                  Effect.map((found) => {
                    const listedBefore =
                      isListed(known, path) ||
                      // Past the limit a path is unknown, not absent: only a known one can have moved.
                      known.length > FILE_LIST_LIMIT
                    return listedBefore !== (found !== null)
                  }),
                ),
              { concurrency: 16 },
            )
            return moved.some(Boolean)
          })

        let stopped = false
        const changeOf = (batch: ReadonlyArray<string | FolderWatchFailed>) =>
          Effect.gen(function* () {
            const failed = batch.some((item) => item instanceof FolderWatchFailed)
            const all = [
              ...new Set(batch.filter((item): item is string => typeof item === "string")),
            ]
            // "": the watcher dropped paths, so any of them may have changed.
            const rescan = all.includes("")
            const paths = all.filter((path) => path !== "")
            const ignoreFileChanged = rescan || paths.some(isIgnoreFile)
            if (
              (ignoreFileChanged || paths.some(isGitStateChange)) &&
              (yield* learnIgnoredFolders(ignoreFileChanged))
            )
              yield* rewatchRoot
            const kept = yield* withoutIgnored(paths.filter((path) => !isUnderGit(path)))
            if (rescan || (yield* changesFileList([...kept, ...paths.filter(isUnderGit)])))
              feed.files = ++lastFiles
            const changes: Array<FolderChange | FolderWatchStopped> =
              rescan || kept.length > 0 || paths.some(isGitStateChange) ? [{ paths: kept }] : []
            if (failed && !stopped) {
              stopped = true
              changes.push({ watchStopped: true, folder: root })
            }
            return changes
          })

        return Stream.merge(raw, gitRaw).pipe(
          Stream.groupedWithin(BATCH_SIZE, BATCH_WINDOW),
          Stream.mapEffect(changeOf),
          Stream.flattenIterable,
          // Before any reader gets the batch, so a listing it asks for next is new.
          Stream.tap(() => Effect.sync(() => (feed.batch = ++lastBatch))),
          // A feed that ended sends no batch, so its last listing would never be read again.
          Stream.ensuring(end),
        )
      })

    const feeds = makeSharedStreams(open)

    return {
      subscribe: feeds.subscribe,
      listFiles: (root) =>
        Effect.gen(function* () {
          const feed = feedsByRoot.get(root)
          if (feed === undefined) return yield* git.listFiles(root)
          let listed = fileListings.get(root)
          if (listed?.generation !== feed.files) {
            const known: ListedFiles["known"] = { current: null }
            const fiber = yield* git.listFiles(root).pipe(
              Effect.tap((paths) =>
                Effect.sync(() => {
                  if (paths !== null)
                    known.current = isSortedUnique(paths) ? paths : [...paths].sort()
                }),
              ),
              // Forked, so a reader that leaves does not interrupt the others waiting on it.
              Effect.forkIn(scope),
            )
            listed = { generation: feed.files, fiber, known }
            fileListings.set(root, listed)
          }
          const { fiber } = listed
          return yield* Fiber.join(fiber).pipe(
            Effect.tapError(() =>
              Effect.sync(() => {
                if (fileListings.get(root)?.fiber !== fiber) return
                fileListings.delete(root)
                // Changes are not counted without a listing, so a generation held across it is stale.
                feed.files = ++lastFiles
              }),
            ),
          )
        }),
      generationOf: (root) => Effect.sync(() => feedsByRoot.get(root)?.files ?? null),
      remember: (key, generation, roots, compute) =>
        Effect.gen(function* () {
          const hit = generation === null ? undefined : remembered.get(key, generation)
          if (hit !== undefined) return hit
          const list = yield* compute
          // A feed may have closed while the list was computed.
          if (generation !== null && roots.every((root) => feedsByRoot.has(root)))
            remembered.set(key, generation, roots, list)
          return list
        }),
      forgetSession: (sessionId) => Effect.sync(() => remembered.forgetSession(sessionId)),
      listChanges: (root) =>
        Effect.gen(function* () {
          const batch = feedsByRoot.get(root)?.batch
          if (batch === undefined) return yield* git.listChanges(root)
          let listed = listings.get(root)
          if (listed?.batch !== batch) {
            // Forked, so a reader that leaves does not interrupt the others waiting on it.
            const fiber = yield* git.listChanges(root).pipe(Effect.forkIn(scope))
            listed = { batch, fiber }
            listings.set(root, listed)
          }
          const { fiber } = listed
          return yield* Fiber.join(fiber).pipe(
            Effect.tapError(() =>
              Effect.sync(() => listings.get(root)?.fiber === fiber && listings.delete(root)),
            ),
          )
        }),
    }
  }),
)

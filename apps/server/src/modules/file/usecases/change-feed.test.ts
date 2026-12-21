import { Effect, Fiber, Layer, PubSub, Stream } from "effect"
import { expect, test, vi } from "vitest"
import { Git } from "../../worktree/usecases/git.ts"
import { ChangeFeed, layerChangeFeed } from "./change-feed.ts"
import { FolderReader } from "./folder-reader.ts"
import { FolderWatcher, FolderWatchFailed } from "./folder-watcher.ts"
import { layerSharedFolderWatch } from "./shared-folder-watch.ts"

const ROOT = "/repo"

// A watcher that keeps the `skip` of each open, as Linux leaves the folders it accepts unwatched.
const makeFake = (fail?: "on open" | "while watching") => {
  const skips: Array<(path: string) => boolean> = []
  const ignored = new Set(["dist"])
  const source = Effect.runSync(PubSub.unbounded<string>())
  const watcher = Layer.succeed(FolderWatcher)({
    open: (_, skip) =>
      Effect.sync(() => skips.push(skip)).pipe(
        Effect.andThen(
          fail === "on open"
            ? Effect.fail(new FolderWatchFailed({ message: "ENOSPC" }))
            : PubSub.subscribe(source),
        ),
        Effect.map((subscription) =>
          fail === "while watching"
            ? Stream.fail(new FolderWatchFailed({ message: "ENOSPC" }))
            : Stream.fromSubscription(subscription),
        ),
      ),
  })
  const git = Layer.succeed(Git)({
    gitDir: () => Effect.succeed(`${ROOT}/.git`),
    ignoredFolders: () => Effect.succeed(new Set(ignored)),
    ignoredNames: (_: string, names: ReadonlyArray<string>) =>
      Effect.succeed(new Set(names.filter((name) => ignored.has(name)))),
  } as never)
  const reader = Layer.succeed(FolderReader)({ realPath: () => Effect.succeed(null) } as never)
  const layer = layerChangeFeed.pipe(
    Layer.provide(layerSharedFolderWatch),
    Layer.provide(Layer.mergeAll(watcher, git, reader)),
  )
  return { skips, ignored, source, layer }
}

const watchesDistAfter = (path: string) => {
  const fake = makeFake()
  return Effect.runPromise(
    Effect.gen(function* () {
      const changes = yield* (yield* ChangeFeed).subscribe(ROOT)
      yield* Stream.runDrain(changes).pipe(Effect.forkScoped)
      expect(fake.skips.map((skip) => skip("dist"))).toEqual([true])
      fake.ignored.delete("dist")
      yield* PubSub.publish(fake.source, path)
      yield* Effect.promise(() =>
        vi.waitFor(() => expect(fake.skips.map((skip) => skip("dist"))).toEqual([false, false])),
      )
    }).pipe(Effect.provide(fake.layer), Effect.scoped),
  )
}

test("a folder that stops being ignored is watched again", () => watchesDistAfter(".gitignore"))

test("an ignored folder that gets a tracked file is watched again", () =>
  watchesDistAfter(".git/index"))

test.each(["on open", "while watching"] as const)(
  "a watch that fails %s reaches the reader once, as a stopped watch of the folder",
  async (failure) => {
    const fake = makeFake(failure)
    const seen = await Effect.runPromise(
      Effect.gen(function* () {
        const changes = yield* (yield* ChangeFeed).subscribe(ROOT)
        return yield* Stream.runCollect(changes)
      }).pipe(Effect.provide(fake.layer), Effect.scoped),
    )
    expect(seen).toEqual([{ watchStopped: true, folder: ROOT }])
  },
)

test("paths the watcher dropped make readers list everything again", () => {
  const fake = makeFake()
  return Effect.runPromise(
    Effect.gen(function* () {
      const feed = yield* ChangeFeed
      const changes = yield* feed.subscribe(ROOT)
      const first = yield* changes.pipe(Stream.take(1), Stream.runCollect, Effect.forkScoped)
      const before = yield* feed.generationOf(ROOT)
      yield* PubSub.publish(fake.source, "")
      expect(yield* Fiber.join(first)).toEqual([{ paths: [] }])
      expect(yield* feed.generationOf(ROOT)).not.toBe(before)
    }).pipe(Effect.provide(fake.layer), Effect.scoped),
  )
})

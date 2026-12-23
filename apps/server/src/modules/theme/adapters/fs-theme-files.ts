import { Effect, Layer, Queue, Stream } from "effect"
import { watch } from "node:fs"
import { mkdir, readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { ThemeFiles, type ThemeFileText } from "../usecases/theme-files.ts"

const EXTENSION = ".json"

const readThemes = async (folder: string): Promise<ReadonlyArray<ThemeFileText>> => {
  const names = (await readdir(folder)).filter(
    (name) => name.endsWith(EXTENSION) && !name.startsWith("."),
  )
  const files = await Promise.all(
    names.toSorted().map(async (name) => {
      const id = name.slice(0, -EXTENSION.length)
      try {
        return { id, text: await readFile(join(folder, name), "utf8") }
      } catch (error) {
        // Deleted since the folder was listed.
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? null : { id, text: null }
      }
    }),
  )
  return files.filter((file) => file !== null)
}

export const layerFsThemeFiles = (ivinHome: string) => {
  const folder = join(ivinHome, "themes")
  return Layer.succeed(ThemeFiles)({
    contents: Stream.callback<void>((queue) =>
      Effect.gen(function* () {
        const watcher = yield* Effect.acquireRelease(
          Effect.tryPromise(async () => {
            await mkdir(folder, { recursive: true, mode: 0o700 })
            return watch(folder, () => Queue.offerUnsafe(queue, undefined))
          }).pipe(
            Effect.catch((error) =>
              Effect.as(Effect.logWarning(`could not watch ${folder}`, error), null),
            ),
          ),
          (watcher) => Effect.sync(() => watcher?.close()),
        )
        // Without a listener, losing the folder would crash the server.
        watcher?.on("error", (error) =>
          Effect.runFork(Effect.logWarning(`stopped watching ${folder}`, error)),
        )
        Queue.offerUnsafe(queue, undefined)
      }),
    ).pipe(
      Stream.debounce("50 millis"),
      Stream.mapEffect(() =>
        Effect.tryPromise(() => readThemes(folder)).pipe(
          Effect.catch((error) =>
            Effect.as(
              Effect.logWarning(`could not read ${folder}`, error),
              [] as ReadonlyArray<ThemeFileText>,
            ),
          ),
        ),
      ),
      Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    ),
  })
}

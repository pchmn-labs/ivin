import { Effect, Layer, Queue, Stream } from "effect"
import { existsSync, type FSWatcher, watch } from "node:fs"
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
        const changed = () => Queue.offerUnsafe(queue, undefined)
        const warn = (error: unknown) =>
          Effect.runFork(Effect.logWarning(`could not watch ${folder}`, error))
        // Without a listener, losing the folder would crash the server.
        const watched = (path: string, onEvent: (name: string | null) => void) =>
          watch(path, (_event, name) => onEvent(name)).on("error", warn)
        let themes: FSWatcher | null = null
        const watchFolder = () => {
          themes?.close()
          themes = existsSync(folder) ? watched(folder, changed) : null
        }
        yield* Effect.acquireRelease(
          Effect.tryPromise(async () => {
            await mkdir(folder, { recursive: true, mode: 0o700 })
            watchFolder()
            // A folder deleted then created again is another one, which the first watcher does not see.
            return watched(ivinHome, (name) => {
              if (name !== "themes") return
              try {
                watchFolder()
              } catch (error) {
                warn(error)
              }
              changed()
            })
          }).pipe(
            Effect.catch((error) =>
              Effect.as(
                Effect.sync(() => warn(error)),
                null,
              ),
            ),
          ),
          (home) =>
            Effect.sync(() => {
              home?.close()
              themes?.close()
            }),
        )
        changed()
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

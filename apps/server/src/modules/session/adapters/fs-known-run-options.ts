import { HarnessRunOptions } from "@ivin/contracts/session"
import { HarnessProvider } from "@ivin/harness"
import { Effect, Layer, Option, Schema, Semaphore } from "effect"
import { readText, writeText } from "../../../shared/adapters/ivin-file.ts"

const KnownFile = Schema.Record(Schema.String, HarnessRunOptions)
type Known = Readonly<Record<string, HarnessRunOptions | undefined>>

const parsed = (text: string | null): Known => {
  try {
    return text === null
      ? {}
      : Option.getOrElse(Schema.decodeUnknownOption(KnownFile)(JSON.parse(text)), () => ({}))
  } catch {
    return {}
  }
}

// Each harness's run options as last listed, kept in `file` so a launch answers before the harness's CLI runs.
export const makeKnownRunOptions = (file: string) => {
  let known: Known | null = null
  const lock = Semaphore.makeUnsafe(1)
  const read = Effect.suspend(() =>
    known !== null
      ? Effect.succeed(known)
      : readText(file).pipe(
          Effect.map(parsed),
          Effect.orElseSucceed((): Known => ({})),
          Effect.tap((all) => Effect.sync(() => void (known ??= all))),
        ),
  )
  const save = (id: string, options: HarnessRunOptions) =>
    lock.withPermits(1)(
      read.pipe(
        Effect.flatMap((all) => {
          known = { ...all, [id]: options }
          return writeText(file, `${JSON.stringify(known)}\n`)
        }),
        Effect.catch((error) => Effect.logWarning(`could not write ${file}`, error)),
      ),
    )
  const refreshes = new Map<string, Effect.Effect<void>>()

  return {
    // The wrapped harness answers with the known options until `refresh` lists them again.
    layer: <E, R>(harness: Layer.Layer<HarnessProvider, E, R>) =>
      Layer.effect(HarnessProvider)(
        Effect.gen(function* () {
          const inner = yield* HarnessProvider
          let listed = false
          const list = inner.runOptions.pipe(
            Effect.tap((options) =>
              Effect.andThen(
                Effect.sync(() => void (listed = true)),
                save(inner.id, options),
              ),
            ),
          )
          refreshes.set(inner.id, Effect.asVoid(list))
          return {
            ...inner,
            runOptions: Effect.suspend(() =>
              listed
                ? inner.runOptions
                : Effect.flatMap(read, (all) => {
                    const options = all[inner.id]
                    return options === undefined ? list : Effect.succeed(options)
                  }),
            ),
          }
        }),
      ).pipe(Layer.provide(harness)),
    // Lists the harness's options again and keeps them.
    refresh: (id: string) => Effect.suspend(() => refreshes.get(id) ?? Effect.void),
  }
}

import { KeybindingsFileUnavailable } from "@ivin/contracts/keybinding"
import { Effect, Layer, Semaphore } from "effect"
import { join } from "node:path"
import { readText, watchIvinFile, writeText } from "../../../shared/adapters/ivin-file.ts"
import { KeybindingsFile } from "../usecases/keybindings-file.ts"

export const layerFsKeybindingsFile = (ivinHome: string) =>
  Layer.effect(KeybindingsFile)(
    Effect.gen(function* () {
      const path = join(ivinHome, "keybindings.json")
      const lock = yield* Semaphore.make(1)
      return {
        path,
        contents: watchIvinFile(ivinHome, "keybindings.json"),
        edit: (change) =>
          lock.withPermits(1)(
            readText(path).pipe(
              Effect.mapError(() => new KeybindingsFileUnavailable({ path, action: "read" })),
              Effect.flatMap(change),
              Effect.flatMap((text) =>
                writeText(path, text).pipe(
                  Effect.mapError(() => new KeybindingsFileUnavailable({ path, action: "write" })),
                ),
              ),
            ),
          ),
      }
    }),
  )

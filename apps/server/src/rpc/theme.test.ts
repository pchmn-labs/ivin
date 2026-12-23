import { builtinThemes } from "@ivin/contracts/builtin-themes"
import { ThemeRpcs, type UserTheme } from "@ivin/contracts/theme"
import { Effect, Layer, Queue, Stream } from "effect"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { layerFsThemeFiles } from "../modules/theme/adapters/fs-theme-files.ts"
import { themeHandlers } from "./handlers/theme.ts"
import { testBaseServerFor } from "./test-server-base.ts"

const { makeClient, serverLayer } = testBaseServerFor(ThemeRpcs, themeHandlers)

const states = (themes: ReadonlyArray<UserTheme>) =>
  themes.map((theme) => [
    theme.id,
    theme._tag === "valid" ? theme.theme.name : theme.problems[0]!.reason,
  ])

test("theme.watch gives the themes of the folder, then again when one is added, edited or deleted, even in a folder created again", async () => {
  const home = mkdtempSync(join(tmpdir(), "ivin-home-"))
  const folder = join(home, "themes")
  const write = (id: string, text: string) => writeFileSync(join(folder, `${id}.json`), text)
  const theme = (name: string) => JSON.stringify({ ...builtinThemes.gruvbox, name })
  mkdirSync(join(folder, "folder.json"), { recursive: true })
  write("mine", `// a comment\n${theme("Mine")}`)
  write("gruvbox", theme("Copy"))
  writeFileSync(join(folder, "notes.txt"), "not a theme")

  const seen = await Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* makeClient()
      const queue = yield* Queue.unbounded<ReadonlyArray<UserTheme>>()
      yield* client["theme.watch"]().pipe(
        Stream.runForEach((themes) => Queue.offer(queue, themes)),
        Effect.forkScoped,
      )
      const next = Queue.take(queue).pipe(Effect.timeout("4 seconds"), Effect.map(states))
      const all = [yield* next]
      write("mine", theme("Edited"))
      all.push(yield* next)
      write("mine", "{")
      all.push(yield* next)
      rmSync(join(folder, "mine.json"))
      all.push(yield* next)
      rmSync(folder, { recursive: true })
      all.push(yield* next)
      mkdirSync(folder)
      yield* Effect.sleep("300 millis")
      write("mine", theme("Again"))
      all.push(yield* next)
      write("mine", theme("Edited again"))
      all.push(yield* next)
      return all
    }).pipe(
      Effect.provide(serverLayer().pipe(Layer.provide(layerFsThemeFiles(home)))),
      Effect.scoped,
    ),
  )

  const others = [
    ["folder", "unreadable"],
    ["gruvbox", "builtinId"],
  ]
  expect(seen).toEqual([
    [...others, ["mine", "Mine"]],
    [...others, ["mine", "Edited"]],
    [...others, ["mine", "notJson"]],
    others,
    [],
    [["mine", "Again"]],
    [["mine", "Edited again"]],
  ])
})

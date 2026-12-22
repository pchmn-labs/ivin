import { Effect, Stream } from "effect"
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, expect, test, vi } from "vitest"
import { MiniAppFiles } from "../usecases/mini-app-files.ts"
import { layerFsMiniAppFiles } from "./fs-mini-app-files.ts"

vi.setConfig({ testTimeout: 15_000 })

const madeFolders: string[] = []
afterAll(() => {
  for (const made of madeFolders) rmSync(made, { recursive: true, force: true })
})
const folder = () => {
  const made = realpathSync(mkdtempSync(join(tmpdir(), "ivin-files-")))
  madeFolders.push(made)
  return made
}

const write = (path: string, text: string) => {
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, text)
}

const withFiles = <A>(use: (files: NonNullable<typeof MiniAppFiles.Service>) => Effect.Effect<A>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* use((yield* MiniAppFiles)!)
    }).pipe(Effect.provide(layerFsMiniAppFiles(folder()))),
  )

const repoWithApp = () => {
  const repo = folder()
  execFileSync("git", ["init", "--quiet"], { cwd: repo })
  write(join(repo, ".gitignore"), ".cache/\n.env.local\n")
  const app = join(repo, ".ivin", "apps", "demo")
  write(join(app, "app.json"), "{}")
  write(join(app, "a.js"), "1")
  return app
}

test("inside a git repository the hash covers what git lists and leaves out ignored files, node_modules and dist", async () => {
  const app = repoWithApp()
  write(join(app, "node_modules", "dep.js"), "x")
  write(join(app, "dist", "out.js"), "x")
  const [before, afterIgnored, afterChange, afterNew] = await withFiles((files) =>
    Effect.gen(function* () {
      const before = yield* files.hash(app)
      write(join(app, ".cache", "x"), "1")
      write(join(app, ".env.local"), "SECRET=1")
      write(join(app, "node_modules", "dep.js"), "y")
      write(join(app, "dist", "out.js"), "y")
      const afterIgnored = yield* files.hash(app)
      write(join(app, "a.js"), "2")
      const afterChange = yield* files.hash(app)
      write(join(app, ".dotfile"), "1")
      return [before, afterIgnored, afterChange, yield* files.hash(app)]
    }),
  )

  expect(afterIgnored).toBe(before)
  expect(afterChange).not.toBe(before)
  expect(afterNew).not.toBe(afterChange)
})

test("a link git lists is not followed out of the folder", async () => {
  const app = repoWithApp()
  const outside = join(folder(), "secret.txt")
  write(outside, "1")
  symlinkSync(outside, join(app, "link.txt"))
  const [before, after] = await withFiles((files) =>
    Effect.gen(function* () {
      const before = yield* files.hash(app)
      write(outside, "2")
      return [before, yield* files.hash(app)]
    }),
  )

  expect(after).toBe(before)
})

test("outside git the walk leaves out .DS_Store, and a gone folder has no hash", async () => {
  const app = join(folder(), "demo")
  write(join(app, "app.json"), "{}")
  const result = await withFiles((files) =>
    Effect.gen(function* () {
      const before = yield* files.hash(app)
      write(join(app, ".DS_Store"), "1")
      const after = yield* files.hash(app)
      return { before, after, gone: yield* files.hash(join(app, "missing")) }
    }),
  )

  expect(result.after).toBe(result.before)
  expect(result.gone).toBeNull()
})

test("a change to a git-ignored file is not announced, and one to a listed file is", async () => {
  const app = repoWithApp()
  const root = join(app, "..")
  const names = await withFiles((files) =>
    Effect.gen(function* () {
      const seen: string[] = []
      let ready = false
      yield* files
        .changes(root, () => void (ready = true))
        .pipe(
          Stream.runForEach(({ name }) => Effect.sync(() => void seen.push(name))),
          Effect.forkChild,
        )
      const wait = (ms: number) => Effect.promise(() => new Promise((r) => setTimeout(r, ms)))
      for (let i = 0; i < 200 && !ready; i++) yield* wait(10)
      // The first change of a folder is always announced; this one settles it.
      write(join(app, "a.js"), "2")
      yield* wait(500)
      seen.length = 0
      write(join(app, ".cache", "x"), "1")
      yield* wait(500)
      const ignored = [...seen]
      write(join(app, "a.js"), "3")
      yield* wait(500)
      return { ignored, listed: [...seen] }
    }),
  )

  expect(names.ignored).toEqual([])
  expect(names.listed).toEqual(["demo"])
})

test("a run's data stays while its folder comes back within a week, and goes once it has been gone a week", async () => {
  const day = 24 * 3600 * 1000
  const app = folder()
  const back = folder()
  const result = await withFiles((files) =>
    Effect.gen(function* () {
      const data = yield* files.dataFolder(app)
      const backData = yield* files.dataFolder(back)
      yield* files.keepPort(app, 41_000)
      rmSync(app, { recursive: true })
      rmSync(back, { recursive: true })
      yield* files.removeDataOfGoneFolders(0)
      mkdirSync(back)
      yield* files.removeDataOfGoneFolders(6 * day)
      const afterSixDays = existsSync(data)
      rmSync(back, { recursive: true })
      yield* files.removeDataOfGoneFolders(8 * day)
      return {
        afterSixDays,
        afterAWeek: existsSync(data),
        port: yield* files.lastPort(app),
        backKept: existsSync(backData),
      }
    }),
  )

  expect(result).toEqual({ afterSixDays: true, afterAWeek: false, port: null, backKept: true })
})

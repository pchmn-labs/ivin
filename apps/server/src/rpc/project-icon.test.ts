import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect } from "effect"
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { layerProjectStandalone, projectHandlers } from "./handlers/project.ts"
import { newDatabase, testBaseServerFor } from "./test-server-base.ts"

const { withServer } = testBaseServerFor(ProjectRpcs, projectHandlers, layerProjectStandalone)

const scratch = () => mkdtempSync(join(tmpdir(), "ivin-icon-source-"))
const image = (name: string, bytes = 100) => {
  const file = join(scratch(), name)
  writeFileSync(file, Buffer.alloc(bytes, 1))
  return file
}

test("a creature and a hue chosen for a project are listed on it and kept when it is closed and opened again", async () => {
  const db = newDatabase()
  const project = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/a/ivin" })
        yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "creature", seed: -42, hue: 3 },
        })
        yield* client["project.close"]({ path: "/a/ivin" })
        const open = yield* client["project.open"]({ path: "/a/ivin" })
        return open.projects[0]
      }),
    { db },
  )

  expect(project?.icon).toEqual({ seed: -42, hue: 3 })
})

test("a project nobody changed has no icon", async () => {
  const open = await withServer((client) => client["project.open"]({ path: "/a/ivin" }))

  expect(open.projects[0]).not.toHaveProperty("icon")
})

test("a hue chosen after a creature keeps the creature", async () => {
  const open = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/ivin" })
      yield* client["project.setIcon"]({ path: "/a/ivin", change: { kind: "creature", seed: 7 } })
      return yield* client["project.setIcon"]({
        path: "/a/ivin",
        change: { kind: "creature", hue: 1 },
      })
    }),
  )

  expect(open.projects[0]?.icon).toEqual({ seed: 7, hue: 1 })
})

test("an image is copied into the data folder, so it stays when the original is deleted", async () => {
  const folder = scratch()
  const source = image("logo.png")
  const { open, url } = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/a/ivin" })
        const open = yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "image", file: source },
        })
        rmSync(source)
        const url = yield* client["project.getIconImage"]({ path: "/a/ivin" })
        return { open, url }
      }),
    { projectIconFolder: folder },
  )

  expect(open.projects[0]?.icon).toMatchObject({
    shown: "image",
    image: { mediaType: "image/png" },
  })
  expect(url).toMatch(/^data:image\/png;base64,/)
  expect(readdirSync(folder)).toHaveLength(1)
})

test("a creature or a letter chosen after an image keeps the image, which can be shown again", async () => {
  const folder = scratch()
  const { creature, letter, back } = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/a/ivin" })
        yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "image", file: image("logo.webp") },
        })
        const creature = yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "creature", seed: 5 },
        })
        const letter = yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "letter" },
        })
        const back = yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "image" },
        })
        return {
          creature: creature.projects[0]?.icon,
          letter: letter.projects[0]?.icon,
          back: back.projects[0]?.icon,
        }
      }),
    { projectIconFolder: folder },
  )

  expect(creature).toMatchObject({ seed: 5, image: { mediaType: "image/webp" } })
  expect(creature).not.toHaveProperty("shown")
  expect(letter).toMatchObject({ seed: 5, shown: "letter" })
  expect(back).toMatchObject({ seed: 5, shown: "image", image: { mediaType: "image/webp" } })
  expect(readdirSync(folder)).toHaveLength(1)
})

test("showing the image fails when no image was ever chosen", async () => {
  const error = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/ivin" })
      return yield* Effect.flip(
        client["project.setIcon"]({ path: "/a/ivin", change: { kind: "image" } }),
      )
    }),
  )

  expect(error).toMatchObject({ _tag: "ProjectIconRejected", reason: "unreadable" })
})

test("showing the image fails, and the creature stays, when its copied file is gone", async () => {
  const folder = scratch()
  const { error, open } = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/a/ivin" })
        yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "image", file: image("logo.png") },
        })
        yield* client["project.setIcon"]({ path: "/a/ivin", change: { kind: "creature", seed: 3 } })
        for (const file of readdirSync(folder)) rmSync(join(folder, file))
        const error = yield* Effect.flip(
          client["project.setIcon"]({ path: "/a/ivin", change: { kind: "image" } }),
        )
        return { error, open: yield* client["project.list"]() }
      }),
    { projectIconFolder: folder },
  )

  expect(error).toMatchObject({ _tag: "ProjectIconRejected", reason: "unreadable" })
  expect(open.projects[0]?.icon).not.toHaveProperty("shown")
})

test("reset removes the choice and the copied file", async () => {
  const folder = scratch()
  const open = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/a/ivin" })
        yield* client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "image", file: image("logo.svg") },
        })
        return yield* client["project.setIcon"]({ path: "/a/ivin", change: { kind: "reset" } })
      }),
    { projectIconFolder: folder },
  )

  expect(open.projects[0]).not.toHaveProperty("icon")
  expect(readdirSync(folder)).toEqual([])
})

test.each([
  ["a file over 1 MB", "big.png", 1024 * 1024 + 1, "too-large"],
  ["a file that is not a supported image", "notes.txt", 10, "type"],
] as const)("%s is rejected and the current icon stays", async (_, name, bytes, reason) => {
  const { error, open } = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/ivin" })
      yield* client["project.setIcon"]({ path: "/a/ivin", change: { kind: "creature", seed: 9 } })
      const error = yield* Effect.flip(
        client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "image", file: image(name, bytes) },
        }),
      )
      return { error, open: yield* client["project.list"]() }
    }),
  )

  expect(error).toMatchObject({ _tag: "ProjectIconRejected", reason })
  expect(open.projects[0]?.icon).toEqual({ seed: 9 })
})

test("a file that cannot be read is rejected", async () => {
  const error = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/ivin" })
      return yield* Effect.flip(
        client["project.setIcon"]({
          path: "/a/ivin",
          change: { kind: "image", file: join(scratch(), "missing.png") },
        }),
      )
    }),
  )

  expect(error).toMatchObject({ _tag: "ProjectIconRejected", reason: "unreadable" })
})

test("an icon cannot be set on a project never opened", async () => {
  const error = await withServer((client) =>
    Effect.flip(client["project.setIcon"]({ path: "/a/none", change: { kind: "reset" } })),
  )

  expect(error._tag).toBe("ProjectNotFound")
})

test("a letter chosen for a project keeps its hue and creature, and a creature chosen after it drops the letter", async () => {
  const { letter, creature } = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/ivin" })
      yield* client["project.setIcon"]({ path: "/a/ivin", change: { kind: "creature", seed: 7 } })
      const letter = yield* client["project.setIcon"]({
        path: "/a/ivin",
        change: { kind: "letter", hue: 2 },
      })
      const creature = yield* client["project.setIcon"]({
        path: "/a/ivin",
        change: { kind: "creature" },
      })
      return { letter: letter.projects[0]?.icon, creature: creature.projects[0]?.icon }
    }),
  )

  expect(letter).toEqual({ seed: 7, hue: 2, shown: "letter" })
  expect(creature).toEqual({ seed: 7, hue: 2 })
})

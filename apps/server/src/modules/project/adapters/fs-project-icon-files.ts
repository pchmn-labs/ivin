import { ProjectIconRejected } from "@ivin/contracts/project"
import { Effect, Layer } from "effect"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { iconExtension, iconMediaType, MAX_ICON_BYTES } from "../rules/icon-file.ts"
import { ProjectIconFiles, ProjectIconFolder } from "../usecases/project-icon-files.ts"

const existing = (folder: string) => {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

const unreadable = new ProjectIconRejected({ reason: "unreadable" })

// `<folder>/<hash of the project's path>.<ext>`: the path names no file, and one image per project.
export const layerFsProjectIconFiles = Layer.effect(ProjectIconFiles)(
  Effect.gen(function* () {
    const { path: folder } = yield* ProjectIconFolder
    const stem = (projectPath: string) => createHash("sha256").update(projectPath).digest("hex")
    const remove = (projectPath: string) =>
      Effect.sync(() => {
        const name = stem(projectPath)
        for (const file of existing(folder)) {
          if (file.startsWith(`${name}.`)) rmSync(join(folder, file), { force: true })
        }
      })
    return {
      remove,
      store: (projectPath, source) =>
        Effect.gen(function* () {
          const mediaType = iconMediaType(source)
          if (mediaType === undefined) return yield* new ProjectIconRejected({ reason: "type" })
          const bytes = yield* Effect.try({
            try: () => {
              if (statSync(source).size > MAX_ICON_BYTES) return "too-large" as const
              return readFileSync(source)
            },
            catch: () => unreadable,
          })
          if (bytes === "too-large") return yield* new ProjectIconRejected({ reason: "too-large" })
          yield* remove(projectPath)
          yield* Effect.try({
            try: () => {
              mkdirSync(folder, { recursive: true })
              writeFileSync(join(folder, `${stem(projectPath)}.${iconExtension(mediaType)}`), bytes)
            },
            catch: () => unreadable,
          })
          return mediaType
        }),
      dataUrl: (projectPath, mediaType) =>
        Effect.try({
          try: () =>
            `data:${mediaType};base64,${readFileSync(
              join(folder, `${stem(projectPath)}.${iconExtension(mediaType)}`),
            ).toString("base64")}`,
          catch: () => unreadable,
        }),
    }
  }),
)

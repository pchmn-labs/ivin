import { noProjectDefaults, ProjectDefaults } from "@ivin/contracts/harness"
import type { ProjectIcon, ProjectIconMediaType } from "@ivin/contracts/project"
import { DateTime, Effect, Layer, PubSub, Stream } from "effect"
import { readFileSync } from "node:fs"
import { Database } from "../../../shared/adapters/database.ts"
import { makeRowDecoding, parseJson, rowDecoder } from "../../../shared/adapters/row-decoding.ts"
import { isWorkspaceFile, workspaceFolders } from "../rules/workspace-file.ts"
import { ProjectStore } from "../usecases/project-store.ts"

interface OpenProjectRow {
  path: string
  name: string
  last_opened_at: number
  seed: number | null
  hue: number | null
  image_media_type: ProjectIconMediaType | null
  image_version: number | null
  shown: "letter" | "image" | null
}

const iconOf = (
  row: Omit<OpenProjectRow, "path" | "name" | "last_opened_at">,
): ProjectIcon | null => {
  if (row.seed === null && row.hue === null && row.image_media_type === null && row.shown === null)
    return null
  return {
    ...(row.seed !== null && { seed: row.seed }),
    ...(row.hue !== null && { hue: row.hue }),
    ...(row.shown !== null && { shown: row.shown }),
    ...(row.image_media_type !== null && {
      image: { version: row.image_version ?? 0, mediaType: row.image_media_type },
    }),
  }
}

const foldersOf = (path: string): readonly string[] | null => {
  if (!isWorkspaceFile(path)) return [path]
  try {
    return workspaceFolders(readFileSync(path, "utf8"), path)
  } catch {
    return null
  }
}

const decodeDefaults = rowDecoder(ProjectDefaults, "project defaults")

export const layerSqliteProjectStore = Layer.effect(ProjectStore)(
  Effect.gen(function* () {
    const db = yield* Database
    const decoding = makeRowDecoding()
    const changed = yield* PubSub.sliding<void>(1)
    const publishChange = PubSub.publish(changed, undefined)
    return {
      save: (project) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO projects (path, name, last_opened_at) VALUES (?, ?, ?)
             ON CONFLICT (path) DO UPDATE SET name = excluded.name, last_opened_at = excluded.last_opened_at`,
          ).run(project.path, project.name, DateTime.toEpochMillis(project.lastOpenedAt))
        }),
      folders: (path) => Effect.sync(() => foldersOf(path)),
      isKnown: (path) =>
        Effect.sync(
          () => db.prepare("SELECT 1 FROM projects WHERE path = ?").get(path) !== undefined,
        ),
      anyKnown: Effect.sync(() => db.prepare("SELECT 1 FROM projects LIMIT 1").get() !== undefined),
      listKnown: Effect.sync(() =>
        (db.prepare("SELECT path FROM projects").all() as unknown as { path: string }[]).map(
          (row) => row.path,
        ),
      ),
      listOpen: Effect.sync(() => {
        const rows = db
          .prepare(
            `SELECT p.path, p.name, p.last_opened_at, i.seed, i.hue, i.image_media_type, i.image_version, i.shown
             FROM open_projects o
             JOIN projects p ON p.path = o.path
             LEFT JOIN project_icons i ON i.path = p.path
             ORDER BY o.position`,
          )
          .all() as unknown as OpenProjectRow[]
        const selected = db.prepare("SELECT selected_project_path FROM workspace").get() as
          | { selected_project_path: string | null }
          | undefined
        return {
          projects: rows.map((row) => {
            const icon = iconOf(row)
            return {
              path: row.path,
              name: row.name,
              lastOpenedAt: DateTime.makeUnsafe(row.last_opened_at),
              folders: foldersOf(row.path) ?? [],
              workspace: isWorkspaceFile(row.path),
              ...(icon !== null && { icon }),
            }
          }),
          selectedPath: selected?.selected_project_path ?? null,
        }
      }),
      addOpen: (path) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT OR IGNORE INTO open_projects (path, position)
             VALUES (?, (SELECT COALESCE(MAX(position) + 1, 0) FROM open_projects))`,
          ).run(path)
        }).pipe(Effect.andThen(publishChange)),
      removeOpen: (path) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM open_projects WHERE path = ?").run(path)
        }).pipe(Effect.andThen(publishChange)),
      select: (path) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO workspace (id, selected_project_path) VALUES (1, ?)
             ON CONFLICT (id) DO UPDATE SET selected_project_path = excluded.selected_project_path`,
          ).run(path)
        }),
      icon: (path) =>
        Effect.sync(() => {
          const row = db
            .prepare(
              "SELECT seed, hue, image_media_type, image_version, shown FROM project_icons WHERE path = ?",
            )
            .get(path) as Parameters<typeof iconOf>[0] | undefined
          return row === undefined ? null : iconOf(row)
        }),
      saveIcon: (path, icon) =>
        Effect.sync(() => {
          if (icon === null) {
            db.prepare("DELETE FROM project_icons WHERE path = ?").run(path)
            return
          }
          db.prepare(
            `INSERT INTO project_icons (path, seed, hue, image_media_type, image_version, shown)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT (path) DO UPDATE SET seed = excluded.seed, hue = excluded.hue,
               image_media_type = excluded.image_media_type, image_version = excluded.image_version,
               shown = excluded.shown`,
          ).run(
            path,
            icon.seed ?? null,
            icon.hue ?? null,
            icon.image?.mediaType ?? null,
            icon.image?.version ?? null,
            icon.shown ?? null,
          )
        }),
      defaults: (path) =>
        decoding((report) => {
          const row = db
            .prepare("SELECT defaults FROM project_defaults WHERE path = ?")
            .get(path) as { defaults: string } | undefined
          if (row === undefined) return noProjectDefaults
          const parsed = parseJson(row.defaults, "project defaults", path, report)
          return parsed === undefined
            ? noProjectDefaults
            : (decodeDefaults(parsed, path, report) ?? noProjectDefaults)
        }),
      saveDefaults: (path, defaults) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO project_defaults (path, defaults) VALUES (?, ?)
             ON CONFLICT (path) DO UPDATE SET defaults = excluded.defaults`,
          ).run(path, JSON.stringify(defaults))
        }),
      trust: (path) =>
        Effect.sync(() => {
          db.prepare("INSERT OR IGNORE INTO trusted_projects (path) VALUES (?)").run(path)
        }).pipe(Effect.andThen(publishChange)),
      trustedProjects: Effect.sync(() =>
        (
          db.prepare("SELECT path FROM trusted_projects").all() as unknown as { path: string }[]
        ).map((row) => row.path),
      ),
      changes: Stream.fromPubSub(changed).pipe(Stream.map(() => undefined)),
    }
  }),
)

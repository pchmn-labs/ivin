import {
  MiniAppAccent,
  MiniAppPermission,
  type MiniAppCommand,
  type MiniAppDisplay,
} from "@ivin/contracts/mini-app"
import * as Schema from "effect/Schema"

export interface MiniAppManifest {
  readonly name: string
  readonly icon: string
  readonly description: string
  readonly display: MiniAppDisplay
  readonly accent: MiniAppAccent | null
  readonly start: string
  readonly edit: string | null
  readonly permissions: ReadonlyArray<MiniAppPermission>
  readonly commands: ReadonlyArray<MiniAppCommand>
}

export type ManifestReading =
  | { readonly kind: "valid"; readonly manifest: MiniAppManifest }
  | { readonly kind: "invalid"; readonly message: string }

const DISPLAYS: ReadonlyArray<MiniAppDisplay> = ["page", "window", "background"]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const invalid = (message: string): ManifestReading => ({ kind: "invalid", message })

const isPermission = Schema.is(MiniAppPermission)
const isAccent = Schema.is(MiniAppAccent)

export const readMiniAppManifest = (text: string | null): ManifestReading => {
  if (text === null) return invalid("app.json is missing.")
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return invalid("app.json is not valid JSON.")
  }
  if (!isRecord(json)) return invalid("app.json must be an object.")
  const { name, icon, description, display, accent, start, edit, permissions, commands } = json
  if (typeof name !== "string" || name.trim() === "") {
    return invalid("name must be a non-empty string.")
  }
  if (icon !== undefined && typeof icon !== "string") return invalid("icon must be a string.")
  if (description !== undefined && typeof description !== "string") {
    return invalid("description must be a string.")
  }
  if (display !== undefined && !DISPLAYS.includes(display as MiniAppDisplay)) {
    return invalid(`display must be one of ${DISPLAYS.join(", ")}.`)
  }
  if (accent !== undefined && !isAccent(accent)) {
    return invalid(`accent must be one of ${MiniAppAccent.literals.join(", ")}.`)
  }
  if (typeof start !== "string" || start.trim() === "") {
    return invalid("start must be a non-empty string.")
  }
  if (edit !== undefined && typeof edit !== "string") return invalid("edit must be a string.")
  if (permissions !== undefined) {
    if (!Array.isArray(permissions)) return invalid("permissions must be an array.")
    for (const permission of permissions) {
      if (!isPermission(permission)) {
        return invalid(`permissions: ${JSON.stringify(permission)} is not a permission.`)
      }
    }
  }
  const readCommands: MiniAppCommand[] = []
  if (commands !== undefined) {
    if (!Array.isArray(commands)) return invalid("commands must be an array.")
    for (const command of commands) {
      if (
        !isRecord(command) ||
        typeof command["id"] !== "string" ||
        typeof command["title"] !== "string"
      ) {
        return invalid("commands must hold objects with a string id and a string title.")
      }
      // No dot, so `app.<folder>.<id>` reads back to one folder and one command.
      if (!/^[A-Za-z0-9_-]+$/.test(command["id"])) {
        return invalid(
          `commands: ${JSON.stringify(command["id"])} must use letters, digits, - and _ only.`,
        )
      }
      if (readCommands.some(({ id }) => id === command["id"])) {
        return invalid(`commands: ${JSON.stringify(command["id"])} is declared twice.`)
      }
      readCommands.push({ id: command["id"], title: command["title"] })
    }
  }
  return {
    kind: "valid",
    manifest: {
      name,
      icon: icon ?? "",
      description: description ?? "",
      display: (display as MiniAppDisplay | undefined) ?? "page",
      accent: accent ?? null,
      start,
      edit: typeof edit === "string" && edit.trim() !== "" ? edit : null,
      permissions: (permissions ?? []) as MiniAppPermission[],
      commands: readCommands,
    },
  }
}

// Sorted, to compare two manifests' permissions and to store them.
export const permissionList = (manifest: MiniAppManifest): ReadonlyArray<string> =>
  [...new Set(manifest.permissions)].toSorted()

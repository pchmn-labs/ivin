import {
  MiniAppAccent,
  MiniAppPermission,
  type MiniAppCommand,
  type MiniAppDisplay,
} from "@ivin/contracts/mini-app"
import * as Schema from "effect/Schema"
import { isMethodId } from "../../plugin/rules/permissions.ts"

export interface MiniAppManifest {
  readonly name: string
  readonly icon: string
  readonly description: string
  readonly display: MiniAppDisplay
  readonly accent: MiniAppAccent | null
  readonly start: string
  readonly edit: string | null
  readonly permissions: ReadonlyArray<MiniAppPermission>
  // The protected methods it lists, by full id.
  readonly methods: ReadonlyArray<string>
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

const GROUPS = [...new Set(MiniAppPermission.literals.map((name) => name.split(".")[0]!))]

interface Permissions {
  readonly permissions: ReadonlyArray<MiniAppPermission>
  readonly methods: ReadonlyArray<string>
}

// `{ "sessions": ["read", "send"] }` → `["sessions.read", "sessions.send"]`, or why it cannot.
const readPermissions = (value: unknown): Permissions | string => {
  if (value === undefined) return { permissions: [], methods: [] }
  if (!isRecord(value)) {
    return 'permissions must be an object of groups and their calls, such as { "sessions": ["read"] }.'
  }
  const read: MiniAppPermission[] = []
  const methods: string[] = []
  for (const [group, calls] of Object.entries(value)) {
    if (!GROUPS.includes(group)) {
      return `permissions: ${JSON.stringify(group)} is not a group (${GROUPS.join(", ")}).`
    }
    if (!Array.isArray(calls)) return `permissions.${group} must be an array of strings.`
    for (const call of calls) {
      if (group === "methods" && typeof call === "string" && isMethodId(call)) {
        if (!methods.includes(call)) methods.push(call)
        continue
      }
      const name = typeof call === "string" ? `${group}.${call}` : null
      if (name === null || !isPermission(name)) {
        const known = MiniAppPermission.literals
          .filter((literal) => literal.startsWith(`${group}.`))
          .map((literal) => literal.slice(group.length + 1))
        const others = group === "methods" ? ", or a protected method's id" : ""
        return `permissions.${group}: ${JSON.stringify(call)} is not a call (${known.join(", ")}${others}).`
      }
      if (!read.includes(name)) read.push(name)
    }
  }
  return { permissions: read, methods }
}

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
  const readPermissionList = readPermissions(permissions)
  if (typeof readPermissionList === "string") return invalid(readPermissionList)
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
      const { description: about, input } = command
      if (about !== undefined && typeof about !== "string") {
        return invalid(`commands: ${JSON.stringify(command["id"])}'s description must be a string.`)
      }
      if (input !== undefined && !isRecord(input)) {
        return invalid(
          `commands: ${JSON.stringify(command["id"])}'s input must be a JSON schema object.`,
        )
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
      readCommands.push({
        id: command["id"],
        title: command["title"],
        ...(about !== undefined && { description: about }),
        ...(input !== undefined && { input: input as Schema.Json }),
      })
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
      ...readPermissionList,
      commands: readCommands,
    },
  }
}

// Sorted, to compare two manifests' permissions and to store them.
export const permissionList = (manifest: MiniAppManifest): ReadonlyArray<string> =>
  [
    ...new Set([...manifest.permissions, ...manifest.methods.map((id) => `methods.${id}`)]),
  ].toSorted()

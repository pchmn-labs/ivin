import type { PluginSettingDeclaration } from "@ivin/contracts/setting"
import { HOST_SLOT_PREFIXES, type ViewDeclaration } from "@ivin/contracts/plugin"
import { placementSettings, readManifestViews } from "./manifest-views.ts"
import { readManifestSettings } from "./manifest-settings.ts"
import { readPermissions } from "./permissions.ts"
import type { Permissions } from "./permissions.ts"

export interface UiManifest {
  readonly id: string
  readonly name: string
  readonly description: string | null
  // The halves' entries, relative to the plugin's folder; null for a half the plugin lacks.
  readonly ui: string | null
  readonly server: string | null
  readonly permissions: Permissions
  // By name, without the plugin's id: the methods only a caller that lists them can call, with what they do.
  readonly protectedMethods: Readonly<Record<string, string>>
  // The declared settings, then one placement setting per view with several placements.
  readonly settings: ReadonlyArray<PluginSettingDeclaration>
  readonly views: ReadonlyArray<ViewDeclaration>
  // The name of a section of the settings page, as written; the window ignores one it does not know.
  readonly settingsSection: string | null
  // An icon name, as written; the window draws the plugin's settings entry with it when it knows it.
  readonly icon: string | null
  // The slots other plugins can add to, each `<id>.<name>`.
  readonly slots: ReadonlyArray<string>
  // The stylesheet, relative to the plugin's folder; null when the plugin has none.
  readonly style: string | null
  // What `ivin mcp` tells the agent about when to use the plugin's tools; null when it declares none.
  readonly agentInstructions: string | null
}

export type ManifestReading =
  | { readonly kind: "valid"; readonly manifest: UiManifest }
  | { readonly kind: "invalid"; readonly reason: string }

const MAX_AGENT_INSTRUCTIONS = 500

// The user reviews the text before an agent gets it, so it may hold nothing the review does not show.
const INVISIBLE = /(?![\n\r\t])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

export const isPluginId = (id: string) => ID.test(id)

const EVENT_PREFIXES = ["session", "tab", "transcript", "setting", "annotation"]

// Why ivin keeps the id for itself; null for an id a plugin can take.
export const reservedIdReason = (id: string): string | null =>
  EVENT_PREFIXES.includes(id)
    ? `"${id}" starts the names of ivin's own events, such as "session.created"; pick another id.`
    : null

const invalid = (reason: string): ManifestReading => ({ kind: "invalid", reason })

const METHOD_NAME = /^[^\s.*]+$/

const SLOT_NAME = /^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$/

const readSlots = (id: string, slots: unknown): ReadonlyArray<string> | string => {
  if (slots === undefined) return []
  if (!Array.isArray(slots)) return "ivin.slots in package.json must be an array of slot names."
  for (const slot of slots) {
    if (typeof slot !== "string" || !slot.startsWith(`${id}.`) || !SLOT_NAME.test(slot)) {
      return `ivin.slots in package.json: ${JSON.stringify(slot)} must start with the plugin's id and a dot, as "${id}.row-end".`
    }
  }
  if (new Set(slots).size !== slots.length) return "ivin.slots in package.json names a slot twice."
  return slots as ReadonlyArray<string>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const readProtectedMethods = (value: unknown): Readonly<Record<string, string>> | string => {
  if (value === undefined) return {}
  if (!isRecord(value)) {
    return 'ivin.protectedMethods in package.json must be an object of method names and their descriptions, such as { "query": "Read GitHub" }.'
  }
  for (const [name, description] of Object.entries(value)) {
    if (!METHOD_NAME.test(name)) {
      return `ivin.protectedMethods in package.json: ${JSON.stringify(name)} is not a method's name, which has no dot, space or * and leaves the plugin's id out.`
    }
    if (typeof description !== "string" || description.trim() === "") {
      return `ivin.protectedMethods.${name} in package.json must be a text that says what the method does.`
    }
  }
  return value as Readonly<Record<string, string>>
}

// The id a manifest gives, valid or not, so a command can name a plugin whose manifest it refuses.
export const declaredId = (text: string | null): string | null => {
  try {
    const ivin: unknown = (JSON.parse(text ?? "null") as { ivin?: unknown } | null)?.ivin
    const id = isRecord(ivin) ? ivin["id"] : undefined
    return typeof id === "string" ? id : null
  } catch {
    return null
  }
}

export const readManifest = (text: string | null): ManifestReading => {
  if (text === null) return invalid("The plugin's folder has no package.json.")
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return invalid(`package.json is not valid JSON: ${(error as Error).message}`)
  }
  const ivin = isRecord(json) ? json["ivin"] : undefined
  if (!isRecord(ivin)) return invalid("package.json has no ivin key, which holds the manifest.")
  const {
    id,
    name,
    ui,
    server,
    permissions,
    protectedMethods,
    settings,
    views,
    settingsSection,
    icon,
    slots,
    style,
    agentInstructions,
  } = ivin
  if (typeof id !== "string" || !ID.test(id)) {
    return invalid("ivin.id in package.json must be lowercase letters, digits and dashes.")
  }
  const reserved = reservedIdReason(id)
  if (reserved !== null) return invalid(`ivin.id in package.json: ${reserved}`)
  if (name !== undefined && typeof name !== "string") {
    return invalid("ivin.name in package.json must be a string.")
  }
  for (const [key, value] of [
    ["ivin.description", ivin["description"]],
    ["description", (json as Record<string, unknown>)["description"]],
  ] as const) {
    if (value !== undefined && typeof value !== "string") {
      return invalid(`${key} in package.json must be a string.`)
    }
  }
  const description = [ivin["description"], (json as Record<string, unknown>)["description"]].find(
    (value): value is string => typeof value === "string" && value.trim() !== "",
  )
  for (const [key, entry] of [
    ["ui", ui],
    ["server", server],
  ] as const) {
    if (entry !== undefined && (typeof entry !== "string" || entry === "")) {
      return invalid(`ivin.${key} in package.json must name a file.`)
    }
  }
  if (ui === undefined && server === undefined) {
    return invalid("package.json names no half: ivin.ui or ivin.server must name a file.")
  }
  const reading = readPermissions(permissions)
  if (reading.kind === "invalid") return invalid(reading.reason)
  const declaredMethods = readProtectedMethods(protectedMethods)
  if (typeof declaredMethods === "string") return invalid(declaredMethods)
  if (settingsSection !== undefined && typeof settingsSection !== "string") {
    return invalid("ivin.settingsSection in package.json must be a string.")
  }
  if (icon !== undefined && (typeof icon !== "string" || icon === "")) {
    return invalid("ivin.icon in package.json must be a non-empty string.")
  }
  if (style !== undefined && (typeof style !== "string" || !style.endsWith(".css"))) {
    return invalid("ivin.style in package.json must name a .css file.")
  }
  if (agentInstructions !== undefined && typeof agentInstructions !== "string") {
    return invalid("ivin.agentInstructions in package.json must be a string.")
  }
  const instructions = agentInstructions?.trim() ?? ""
  if (instructions.length > MAX_AGENT_INSTRUCTIONS) {
    return invalid(
      `ivin.agentInstructions in package.json has ${instructions.length} characters, more than the ${MAX_AGENT_INSTRUCTIONS} allowed.`,
    )
  }
  const invisible = INVISIBLE.exec(instructions)?.[0].codePointAt(0)
  if (invisible !== undefined) {
    return invalid(
      `ivin.agentInstructions in package.json holds an invisible character, U+${invisible.toString(16).toUpperCase().padStart(4, "0")}.`,
    )
  }
  const declaredSlots = readSlots(id, slots)
  if (typeof declaredSlots === "string") return invalid(declaredSlots)
  // Its slots' names would start like the app's; without slots the id stays free, as the built-in composer's.
  if (declaredSlots.length > 0 && (HOST_SLOT_PREFIXES as ReadonlyArray<string>).includes(id)) {
    return invalid(
      `ivin.id in package.json: "${id}" starts the app's own slot names, so it cannot declare slots; pick another id.`,
    )
  }
  const declared = readManifestSettings(id, name ?? id, settings)
  if (declared.kind === "invalid") return invalid(declared.reason)
  const declaredViews = readManifestViews(views)
  if (declaredViews.kind === "invalid") return invalid(declaredViews.reason)
  return {
    kind: "valid",
    manifest: {
      id,
      name: name ?? id,
      description: description ?? null,
      ui: (ui as string | undefined) ?? null,
      server: (server as string | undefined) ?? null,
      permissions: reading.permissions,
      protectedMethods: declaredMethods,
      settings: [...declared.settings, ...placementSettings(id, name ?? id, declaredViews.views)],
      views: declaredViews.views,
      settingsSection: settingsSection ?? null,
      icon: icon ?? null,
      slots: declaredSlots,
      style: style ?? null,
      agentInstructions: instructions === "" ? null : instructions,
    },
  }
}

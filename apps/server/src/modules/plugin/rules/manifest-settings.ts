import type { PluginSettingDeclaration, PluginSettingField } from "@ivin/contracts/setting"
import { acceptsPluginSetting } from "@ivin/contracts/setting"

export type ManifestSettingsReading =
  | { readonly kind: "valid"; readonly settings: ReadonlyArray<PluginSettingDeclaration> }
  | { readonly kind: "invalid"; readonly reason: string }

const KEY = /^[A-Za-z][A-Za-z0-9_-]*$/
const TYPES = ["boolean", "number", "string", "list"] as const
const FIELD_TYPES = ["boolean", "number", "string"] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const invalid = (reason: string): ManifestSettingsReading => ({ kind: "invalid", reason })

const readValues = (at: string, type: unknown, values: unknown) => {
  if (values === undefined) return { ok: true as const, values: undefined }
  if (type !== "string") return { ok: false as const, reason: `${at}.values is only for a string.` }
  if (
    !Array.isArray(values) ||
    values.length === 0 ||
    !values.every((item) => typeof item === "string")
  ) {
    return { ok: false as const, reason: `${at}.values must be a non-empty list of strings.` }
  }
  return { ok: true as const, values: values as ReadonlyArray<string> }
}

const readFields = (
  at: string,
  declared: unknown,
): { ok: true; fields: ReadonlyArray<PluginSettingField> } | { ok: false; reason: string } => {
  if (!isRecord(declared) || Object.keys(declared).length === 0) {
    return { ok: false, reason: `${at} must be an object with at least one field.` }
  }
  const fields: PluginSettingField[] = []
  for (const [key, field] of Object.entries(declared)) {
    const fieldAt = `${at}.${key}`
    if (!KEY.test(key)) {
      return {
        ok: false,
        reason: `${fieldAt} is not a valid key: use letters, digits, dashes and underscores.`,
      }
    }
    if (!isRecord(field)) return { ok: false, reason: `${fieldAt} must be an object.` }
    const { type, title, values, format, tryLabel } = field
    if (!FIELD_TYPES.includes(type as (typeof FIELD_TYPES)[number])) {
      return { ok: false, reason: `${fieldAt}.type must be "boolean", "number" or "string".` }
    }
    if (typeof title !== "string" || title === "") {
      return { ok: false, reason: `${fieldAt}.title must be a non-empty string.` }
    }
    const allowed = readValues(fieldAt, type, values)
    if (!allowed.ok) return allowed
    if (format !== undefined && (format !== "regex" || type !== "string" || values !== undefined)) {
      return {
        ok: false,
        reason: `${fieldAt}.format can only be "regex", on a string field without values.`,
      }
    }
    if (
      tryLabel !== undefined &&
      (format !== "regex" || typeof tryLabel !== "string" || tryLabel === "")
    ) {
      return {
        ok: false,
        reason: `${fieldAt}.tryLabel must be a non-empty string, on a regex field.`,
      }
    }
    fields.push({
      key,
      type: type as (typeof FIELD_TYPES)[number],
      title,
      ...(allowed.values !== undefined && { values: allowed.values }),
      ...(format === "regex" && { format }),
      ...(tryLabel !== undefined && { tryLabel }),
    })
  }
  return { ok: true, fields }
}

export const readManifestSettings = (
  pluginId: string,
  pluginName: string,
  declared: unknown,
): ManifestSettingsReading => {
  if (declared === undefined) return { kind: "valid", settings: [] }
  if (!isRecord(declared)) return invalid("ivin.settings in package.json must be an object.")
  const settings: PluginSettingDeclaration[] = []
  for (const [key, setting] of Object.entries(declared)) {
    const at = `ivin.settings.${key}`
    if (!KEY.test(key)) {
      return invalid(`${at} is not a valid key: use letters, digits, dashes and underscores.`)
    }
    if (!isRecord(setting)) return invalid(`${at} in package.json must be an object.`)
    const { type, default: value, title, description, values, items, itemName } = setting
    if (!TYPES.includes(type as (typeof TYPES)[number])) {
      return invalid(`${at}.type must be "boolean", "number", "string" or "list".`)
    }
    if (typeof title !== "string" || title === "") {
      return invalid(`${at}.title must be a non-empty string.`)
    }
    if (typeof description !== "string" || description === "") {
      return invalid(`${at}.description must be a non-empty string.`)
    }
    const allowed = readValues(at, type, values)
    if (!allowed.ok) return invalid(allowed.reason)
    let fields: ReadonlyArray<PluginSettingField> | undefined
    if (type === "list") {
      const read = readFields(`${at}.items`, items)
      if (!read.ok) return invalid(read.reason)
      fields = read.fields
    } else if (items !== undefined || itemName !== undefined) {
      return invalid(
        `${at}.${items !== undefined ? "items" : "itemName"} is only for a list setting.`,
      )
    }
    if (itemName !== undefined && (typeof itemName !== "string" || itemName === "")) {
      return invalid(`${at}.itemName must be a non-empty string.`)
    }
    const declaration = {
      type: type as (typeof TYPES)[number],
      ...(allowed.values !== undefined && { values: allowed.values }),
      ...(fields !== undefined && { items: fields }),
      ...(typeof itemName === "string" && { itemName }),
    }
    if (!acceptsPluginSetting(declaration, value)) {
      return invalid(
        allowed.values !== undefined
          ? `${at}.default must be one of ${allowed.values.join(", ")}.`
          : type === "list"
            ? `${at}.default must be a list of items with the fields of ${at}.items.`
            : `${at}.default must be a ${String(type)}.`,
      )
    }
    settings.push({
      pluginId,
      pluginName,
      key,
      ...declaration,
      default: value,
      title,
      description,
    })
  }
  return { kind: "valid", settings }
}

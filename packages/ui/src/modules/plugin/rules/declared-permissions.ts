import type { MethodDescriptions, PluginPermissions } from "@ivin/contracts/plugin"

const KEYS = ["harness", "exec", "fetch", "sessions"] as const

// One line per key, then one per protected method, with what it does when its plugin is there to say it.
export const declaredPermissions = (
  permissions: PluginPermissions,
  descriptions: MethodDescriptions = {},
) => [
  ...KEYS.filter((key) => permissions[key].length > 0).map((key) => ({
    key,
    values: permissions[key].join(", "),
  })),
  ...permissions.methods.map((id) => ({
    key: "methods" as const,
    values: Object.hasOwn(descriptions, id) ? `${id}: ${descriptions[id]}` : id,
  })),
]

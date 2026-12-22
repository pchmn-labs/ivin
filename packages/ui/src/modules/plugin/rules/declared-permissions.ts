import type { PluginPermissions } from "@ivin/contracts/plugin"

const KEYS = ["harness", "exec", "fetch", "sessions"] as const

export const declaredPermissions = (permissions: PluginPermissions) =>
  KEYS.filter((key) => permissions[key].length > 0).map((key) => ({
    key,
    values: permissions[key].join(", "),
  }))

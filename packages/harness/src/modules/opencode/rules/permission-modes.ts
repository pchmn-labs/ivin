import type { PermissionModes } from "../../acp/rules/config-options.ts"

const MANUAL = "manual"
const BUILD = "build"

// OpenCode's own defaults run edits and commands without asking.
const ASK_BEFORE_CHANGES = JSON.stringify({ permission: { edit: "ask", bash: "ask" } })

// OpenCode's modes are its agents (build, plan, the user's own); `manual` is build asking before edits and commands.
export const openCodePermissionModes: PermissionModes = {
  offered: (modes) => ({
    values: [
      { value: MANUAL, name: "Manual", description: "Asks before edits and commands" },
      ...modes,
    ],
    default: MANUAL,
  }),
  apply: (permissionMode) =>
    permissionMode === MANUAL
      ? { mode: BUILD, env: { OPENCODE_CONFIG_CONTENT: ASK_BEFORE_CHANGES } }
      : { mode: permissionMode, env: {} },
}

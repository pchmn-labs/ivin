import type { PermissionModes } from "../../acp/rules/config-options.ts"
import { CONFIG_VARIABLE, parseInlineConfig, recordAt } from "./inline-config.ts"

const MANUAL = "manual"
const BUILD = "build"
const ASKED = ["edit", "bash"]

// A rule that is not an object (`"allow"`) stands for every tool; a denial stays.
const askBeforeChanges = (permission: unknown) => {
  const rules =
    typeof permission === "string"
      ? { "*": permission }
      : typeof permission === "object" && permission !== null
        ? (permission as Record<string, unknown>)
        : {}
  return {
    ...rules,
    ...Object.fromEntries(ASKED.map((tool) => [tool, rules[tool] === "deny" ? "deny" : "ask"])),
  }
}

// OpenCode's defaults run edits and commands without asking, and an agent's own rules win over the global ones.
const manualConfig = (inherited: string | undefined) => {
  const config = parseInlineConfig(inherited)
  const agents = recordAt(config, "agent")
  const build = recordAt(agents, BUILD)
  return JSON.stringify({
    ...config,
    permission: askBeforeChanges(config["permission"]),
    agent: { ...agents, [BUILD]: { ...build, permission: askBeforeChanges(build["permission"]) } },
  })
}

// OpenCode's modes are its agents (build, plan, the user's own); `manual` is build asking before edits and commands.
export const openCodePermissionModes: PermissionModes = {
  offered: (modes) => ({
    values: [
      { value: MANUAL, name: "Manual", description: "Asks before edits and commands" },
      ...modes,
    ],
    default: MANUAL,
  }),
  apply: (permissionMode, env) =>
    permissionMode === MANUAL
      ? { mode: BUILD, env: { [CONFIG_VARIABLE]: manualConfig(env[CONFIG_VARIABLE]) } }
      : { mode: permissionMode, env: {} },
}

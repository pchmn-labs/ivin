import type { AgentCommand } from "@ivin/contracts/session"

const TAGS = { user: "User skill", plugin: "Plugin skill", "built-in": "Built-in skill" }

export const agentCommandTag = (source: AgentCommand["source"], projectName: string) => {
  if (source === null) return "Command"
  if (source === "project")
    return `${projectName.charAt(0).toUpperCase()}${projectName.slice(1)} skill`
  return TAGS[source]
}

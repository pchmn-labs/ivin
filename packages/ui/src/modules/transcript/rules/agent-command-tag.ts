import type { AgentCommand } from "@ivin/contracts/session"

const TAGS = {
  project: "Project skill",
  user: "User skill",
  plugin: "Plugin skill",
  "built-in": "Built-in skill",
}

export const agentCommandTag = (source: AgentCommand["source"]) =>
  source === null ? "Command" : TAGS[source]

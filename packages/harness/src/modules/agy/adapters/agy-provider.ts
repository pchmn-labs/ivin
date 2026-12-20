import { homedir } from "node:os"
import { join } from "node:path"
import type { Duration } from "effect"
import { type AcpAgent, layerAcp } from "../../acp/adapters/acp-provider.ts"
import { agentModes, plainModelName } from "../../acp/rules/config-options.ts"
import { AGY_TOOL_KINDS } from "../rules/tool-kinds.ts"
import { completeTextWithAgy } from "./complete-text.ts"

const COMPLETE_TEXT_TIMEOUT: Duration.Input = "30 seconds"

export const agyAgent: AcpAgent = {
  id: "agy",
  name: "Antigravity",
  command: "agy",
  args: ["acp"],
  install: "https://antigravity.google/download",
  skillsFolder: join(homedir(), ".agents", "skills"),
  completeText: (prompt) => completeTextWithAgy(prompt, COMPLETE_TEXT_TIMEOUT),
  permissionModes: agentModes,
  modelName: plainModelName,
  toolKinds: AGY_TOOL_KINDS,
  tasks: null,
  thoughtsHeadSteps: false,
  refusesOtherFolder: () => false,
}

export const layerAgy = layerAcp(agyAgent)

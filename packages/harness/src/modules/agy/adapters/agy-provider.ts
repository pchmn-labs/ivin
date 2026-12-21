import { homedir } from "node:os"
import { dirname, join } from "node:path"
import type { Duration } from "effect"
import { type AcpAgent, layerAcp } from "../../acp/adapters/acp-provider.ts"
import { agentModes, plainModelName } from "../../acp/rules/config-options.ts"
import { describeAgyError } from "../rules/describe-error.ts"
import { agyTasks } from "../rules/subagent-transcript.ts"
import { AGY_TOOL_KINDS } from "../rules/tool-kinds.ts"
import { existingPaths } from "../../../shared/existing-paths.ts"
import { AGY_BRAIN } from "./brain-files.ts"
import { watchCommands } from "./command-files.ts"
import { watchCompactions } from "./compaction-files.ts"
import { watchSubagents } from "./subagent-files.ts"
import { completeTextWithAgy } from "./complete-text.ts"

const COMPLETE_TEXT_TIMEOUT: Duration.Input = "30 seconds"

export const agyAgent: AcpAgent = {
  id: "agy",
  name: "Antigravity",
  command: "agy",
  args: ["acp"],
  install: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
  skillsFolder: join(homedir(), ".agents", "skills"),
  skillFolders: {
    project: [".agents/skills", "_agents/skills"],
    home: [".agents/skills", ".gemini/config/skills"],
  },
  completeText: (prompt) => completeTextWithAgy(prompt, COMPLETE_TEXT_TIMEOUT),
  permissionModes: agentModes,
  modelName: plainModelName,
  toolKinds: AGY_TOOL_KINDS,
  tasks: agyTasks,
  watchTasks: (sessionId, notice, agentPid) => {
    const stopSubagents = watchSubagents(sessionId, notice)
    const commands = watchCommands(sessionId, notice, agentPid)
    const stopCompactions = watchCompactions(sessionId, notice)
    return {
      stop: () => {
        stopSubagents()
        commands.stop()
        stopCompactions()
      },
      groupsOf: commands.groupsOf,
    }
  },
  thoughtsHeadSteps: true,
  refusesOtherFolder: () => false,
  describeError: describeAgyError,
  providerFiles: (providerSessionId) =>
    existingPaths([
      join(AGY_BRAIN, providerSessionId),
      join(dirname(AGY_BRAIN), "conversations", `${providerSessionId}.db`),
    ]),
}

export const layerAgy = layerAcp(agyAgent)

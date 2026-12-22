import { homedir } from "node:os"
import { join } from "node:path"
import { type Duration, Effect } from "effect"
import { existingPaths } from "../../../shared/existing-paths.ts"
import { type AcpAgent, layerAcp } from "../../acp/adapters/acp-provider.ts"
import { refusesOtherFolder } from "../rules/folder-refusal.ts"
import { openCodeModelName } from "../rules/model-name.ts"
import { openCodePermissionModes } from "../rules/permission-modes.ts"
import { openCodeTasks } from "../rules/background-tasks.ts"
import { todoChange } from "../rules/todo-change.ts"
import { OPENCODE_TOOL_KINDS } from "../rules/tool-kinds.ts"
import { sessionEffort } from "../rules/tui-effort.ts"
import { openCodeUpdates } from "./updates.ts"
import { completeTextWithOpenCode } from "./complete-text.ts"
import { readTuiState } from "./tui-state.ts"

const COMPLETE_TEXT_TIMEOUT: Duration.Input = "30 seconds"

export const openCodeAgent: AcpAgent = {
  id: "opencode",
  name: "OpenCode",
  command: "opencode",
  args: ["acp"],
  install: "npm install -g opencode-ai",
  updates: openCodeUpdates,
  skillsFolder: null,
  skillFolders: {
    project: [".opencode/skills", ".opencode/skill", ".claude/skills", ".agents/skills"],
    home: [".config/opencode/skills", ".config/opencode/skill", ".claude/skills", ".agents/skills"],
  },
  completeText: (prompt) => completeTextWithOpenCode(prompt, COMPLETE_TEXT_TIMEOUT),
  permissionModes: openCodePermissionModes,
  modelName: openCodeModelName,
  sessionEffort: (effort, model) =>
    Effect.map(readTuiState, (tuiState) => sessionEffort(effort, tuiState, model)),
  toolKinds: OPENCODE_TOOL_KINDS,
  todoChange,
  tasks: openCodeTasks,
  thoughtsHeadSteps: true,
  refusesOtherFolder,
  // OpenCode keeps every session in one database.
  providerFiles: () =>
    existingPaths([
      join(
        process.env["XDG_DATA_HOME"] || join(homedir(), ".local", "share"),
        "opencode",
        "opencode.db",
      ),
    ]),
}

export const layerOpenCode = layerAcp(openCodeAgent)

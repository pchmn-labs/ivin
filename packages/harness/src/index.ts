export {
  HarnessError,
  HarnessProvider,
  type ApprovalDecision,
  type QuestionAnswers,
  type RequestAnswer,
  type HarnessRun,
  type McpServer,
  type ProgramUpdates,
  type StartInput,
  type TodoChange,
  type ToolActivity,
  type ToolOutcome,
  type ToolUse,
  type TurnRef,
  type UserMessage,
} from "./shared/harness-provider.ts"
export { HarnessVariables, type Variables } from "./shared/harness-variables.ts"
export { Harnesses, harnessesOf, layerHarnesses, type Provider } from "./shared/harnesses.ts"
export {
  demoAgentCommands,
  demoAnswer,
  demoApprovalScript,
  demoPrScript,
  demoPrUrl,
  demoQuestionScript,
  demoShotScript,
  demoShotTurnFor,
  demoScript,
  demoUsage,
} from "./modules/scripted/adapters/demo-script.ts"
export {
  layerScripted,
  scriptedFailure,
  scriptedLater,
  scriptedRead,
  scriptedRunOptions,
  type ScriptedElement,
  type ScriptedFailure,
  type ScriptedOptions,
  type ScriptedRead,
  type ScriptedSend,
} from "./modules/scripted/adapters/scripted-provider.ts"
export { layerClaude } from "./modules/claude/adapters/claude-provider.ts"
export { layerOpenCode } from "./modules/opencode/adapters/opencode-provider.ts"
export { layerAgy } from "./modules/agy/adapters/agy-provider.ts"

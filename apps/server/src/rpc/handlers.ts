import { Layer } from "effect"
import { annotationHandlers } from "./handlers/annotation.ts"
import { cliHandlers } from "./handlers/cli.ts"
import { fileHandlers } from "./handlers/file.ts"
import { keybindingHandlers } from "./handlers/keybinding.ts"
import { languageServerHandlers } from "./handlers/language-server.ts"
import { logHandlers } from "./handlers/log.ts"
import { miniAppHandlers } from "./handlers/mini-app.ts"
import { onboardingHandlers } from "./handlers/onboarding.ts"
import { pluginHandlers } from "./handlers/plugin.ts"
import { projectHandlers } from "./handlers/project.ts"
import { reviewCommentHandlers } from "./handlers/review-comment.ts"
import { serverHandlers } from "./handlers/server.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { settingHandlers } from "./handlers/setting.ts"
import { tabHandlers } from "./handlers/tab.ts"
import { terminalHandlers } from "./handlers/terminal.ts"
import { themeHandlers } from "./handlers/theme.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { worktreeHandlers } from "./handlers/worktree.ts"

export { layerServices, layerServicesWith } from "./handlers/services.ts"

export const handlers = Layer.mergeAll(
  logHandlers,
  settingHandlers,
  themeHandlers,
  keybindingHandlers,
  pluginHandlers,
  cliHandlers,
  projectHandlers,
  worktreeHandlers,
  transcriptHandlers,
  annotationHandlers,
  reviewCommentHandlers,
  sessionHandlers,
  tabHandlers,
  terminalHandlers,
  fileHandlers,
  serverHandlers,
  languageServerHandlers,
  onboardingHandlers,
  miniAppHandlers,
)

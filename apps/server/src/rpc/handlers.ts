import { Rpcs } from "@ivin/contracts/rpcs"
import { annotationHandlers } from "./handlers/annotation.ts"
import { fileHandlers } from "./handlers/file.ts"
import { languageServerHandlers } from "./handlers/language-server.ts"
import { logFailures } from "./handlers/log-failures.ts"
import { miniAppHandlers } from "./handlers/mini-app.ts"
import { pluginHandlers } from "./handlers/plugin.ts"
import { projectHandlers } from "./handlers/project.ts"
import { reviewCommentHandlers } from "./handlers/review-comment.ts"
import { serverMiscHandlers } from "./handlers/server-misc.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { settingKeybindingHandlers } from "./handlers/setting-keybinding.ts"
import { tabHandlers } from "./handlers/tab.ts"
import { terminalHandlers } from "./handlers/terminal.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { worktreeHandlers } from "./handlers/worktree.ts"

export { layerServices, layerServicesWith } from "./handlers/services.ts"

export const handlers = Rpcs.toLayer(
  logFailures(
    Rpcs.of({
      ...serverMiscHandlers,
      ...annotationHandlers,
      ...reviewCommentHandlers,
      ...settingKeybindingHandlers,
      ...pluginHandlers,
      ...projectHandlers,
      ...tabHandlers,
      ...sessionHandlers,
      ...worktreeHandlers,
      ...terminalHandlers,
      ...languageServerHandlers,
      ...miniAppHandlers,
      ...fileHandlers,
      ...transcriptHandlers,
    }),
  ),
)

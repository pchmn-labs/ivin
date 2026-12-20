import { Effect } from "effect"
import { Rpcs } from "@ivin/contracts/rpcs"
import { makeAnnotation } from "./fake-server/annotation.ts"
import { fileBrowseHandlers } from "./fake-server/file-browse.ts"
import { fileContentHandlers } from "./fake-server/file-content.ts"
import { fileEntryHandlers } from "./fake-server/file-entry.ts"
import { fileGitHandlers } from "./fake-server/file-git.ts"
import { fileControls } from "./fake-server/file-store.ts"
import { makeLanguageServer } from "./fake-server/language-server.ts"
import { makeMiniApp } from "./fake-server/mini-app.ts"
import { makePlugin } from "./fake-server/plugin.ts"
import { makeProject } from "./fake-server/project.ts"
import { reviewCommentHandlers } from "./fake-server/review-comment.ts"
import { makeRpcLayer } from "./fake-server/rpc-layer.ts"
import { makeServer } from "./fake-server/server.ts"
import { makeSessionMessage } from "./fake-server/session-message.ts"
import { makeSession } from "./fake-server/session.ts"
import { makeSettingKeybinding } from "./fake-server/setting-keybinding.ts"
import { type FakeOptions, makeState } from "./fake-server/state.ts"
import { makeTab } from "./fake-server/tab.ts"
import { makeTerminal } from "./fake-server/terminal.ts"
import { makeTranscript } from "./fake-server/transcript.ts"
import type { FakeServer } from "./fake-server/types.ts"
import { makeWorktree } from "./fake-server/worktree.ts"

export const makeFakeServer = (options: FakeOptions = {}): FakeServer => {
  const state = makeState(options)
  const server = makeServer(state)
  const plugin = makePlugin()
  const settingKeybinding = makeSettingKeybinding(state)
  const project = makeProject(state)
  const tab = makeTab(state)
  const session = makeSession(state)
  const sessionMessage = makeSessionMessage(state)
  const worktree = makeWorktree(state)
  const transcript = makeTranscript(state)
  const annotation = makeAnnotation(state)
  const terminal = makeTerminal(state)
  const miniApp = makeMiniApp()
  const languageServer = makeLanguageServer()

  const client = Rpcs.of({
    ...server.handlers,
    ...plugin.handlers,
    ...settingKeybinding.handlers,
    ...project.handlers,
    ...tab.handlers,
    ...session.handlers,
    ...sessionMessage.handlers,
    ...worktree.handlers,
    ...transcript.handlers,
    ...annotation.handlers,
    ...reviewCommentHandlers(state),
    ...fileBrowseHandlers(state),
    ...fileContentHandlers(state),
    ...fileGitHandlers(state),
    ...fileEntryHandlers(state),
    ...terminal.handlers,
    ...miniApp.handlers,
    ...languageServer.handlers,
  })
  const rpc = makeRpcLayer(client)

  const fake: FakeServer = {
    layer: rpc.layer,
    ...server.controls,
    ...plugin.controls,
    ...settingKeybinding.controls,
    ...project.controls,
    ...tab.controls,
    ...session.controls,
    ...sessionMessage.controls,
    ...worktree.controls,
    ...transcript.controls,
    ...annotation.controls,
    ...fileControls(state.file),
    ...terminal.controls,
    ...miniApp.controls,
    ...languageServer.controls,
    ...rpc.controls,
    openProject: (path) => void Effect.runSync(client["project.open"]({ path })),
    openTab: (sessionId) => void Effect.runSync(client["tab.open"]({ sessionId })),
  }
  state.fake = fake
  return fake
}

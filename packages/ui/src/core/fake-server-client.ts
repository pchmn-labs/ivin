import type { Harness, HarnessRunOptions } from "@ivin/contracts/session"
import { fakeAnnotationSlice } from "./fake-server/annotation.ts"
import { fakeCliSlice } from "./fake-server/cli.ts"
import { composeFakeServer, makeFakeClock } from "./fake-server/core.ts"
import { fakeFileSlice } from "./fake-server/file.ts"
import { fakeKeybindingSlice } from "./fake-server/keybinding.ts"
import { fakeLanguageServerSlice } from "./fake-server/language-server.ts"
import { fakeLogSlice } from "./fake-server/log.ts"
import { fakeMiniAppSlice } from "./fake-server/mini-app.ts"
import { fakeOnboardingSlice } from "./fake-server/onboarding.ts"
import { fakePluginSlice } from "./fake-server/plugin.ts"
import { fakeProjectSlice, type FakeProjectSeed } from "./fake-server/project.ts"
import { fakeReviewCommentSlice } from "./fake-server/review-comment.ts"
import { fakeServerSlice } from "./fake-server/server.ts"
import { fakeSessionSlice } from "./fake-server/session.ts"
import { fakeSettingSlice } from "./fake-server/setting.ts"
import { fakeTabSlice } from "./fake-server/tab.ts"
import { fakeTerminalSlice } from "./fake-server/terminal.ts"
import { fakeThemeSlice } from "./fake-server/theme.ts"
import { fakeTranscriptSlice } from "./fake-server/transcript.ts"
import { fakeWorktreeSlice } from "./fake-server/worktree.ts"

export interface FakeOptions {
  readonly project?: FakeProjectSeed
  readonly harness?: Harness
  readonly runOptions?: HarnessRunOptions
  // Other harnesses the server runs, after `harness`; a null `runOptions` is one not installed.
  readonly otherHarnesses?: ReadonlyArray<{
    readonly id: Harness
    readonly runOptions: HarnessRunOptions | null
  }>
}

export const makeFakeServer = (options: FakeOptions = {}) => {
  const clock = makeFakeClock()
  const log = fakeLogSlice()
  const onboarding = fakeOnboardingSlice()
  const cli = fakeCliSlice()
  const setting = fakeSettingSlice()
  const keybinding = fakeKeybindingSlice()
  const server = fakeServerSlice({
    ...options,
    settingsProblem: () => setting.current.problem,
    keybindingsProblem: () => keybinding.current.problem,
  })
  const plugin = fakePluginSlice()
  const annotation = fakeAnnotationSlice({ clock })
  const worktree = fakeWorktreeSlice()
  const languageServer = fakeLanguageServerSlice()
  const miniApp = fakeMiniAppSlice()

  let tab!: ReturnType<typeof fakeTabSlice>
  let session!: ReturnType<typeof fakeSessionSlice>

  const project = fakeProjectSlice({
    ...(options.project !== undefined && { project: options.project }),
    clock,
    onClose: (path) => tab.removeProjectTabs(path),
  })
  const transcript = fakeTranscriptSlice({
    sessions: () => session.sessions,
    isTabOpen: (sessionId) => tab.hasOpenTab(sessionId),
  })
  session = fakeSessionSlice({
    ...options,
    clock,
    transcript: transcript.shared,
    worktree: worktree.shared,
    onArchive: (archived) => void tab.removeTab(archived),
    onDelete: (deleted) => {
      tab.removeTab(deleted)
      annotation.removeForSession(deleted.id)
    },
  })
  tab = fakeTabSlice({
    sessions: session.sessions,
    saveSession: session.saveSession,
    hasProject: project.hasProject,
    stopAgentOnClose: () => setting.current.settings.tabs.stopAgentOnClose,
  })
  const reviewComment = fakeReviewCommentSlice({
    clock,
    hasSession: (sessionId) => session.sessions.has(sessionId),
  })
  const file = fakeFileSlice({ sessions: session.sessions })
  const terminal = fakeTerminalSlice({ clock, sessions: session.sessions })

  return composeFakeServer(
    log,
    onboarding,
    cli,
    server,
    plugin,
    setting,
    fakeThemeSlice(),
    keybinding,
    project,
    tab,
    session,
    worktree,
    transcript,
    annotation,
    reviewComment,
    file,
    terminal,
    miniApp,
    languageServer,
  )
}

export type FakeServer = ReturnType<typeof makeFakeServer>

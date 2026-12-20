import type { Harness, HarnessRunOptions } from "@ivin/contracts/session"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { fakeKeybindingSlice } from "../../../core/fake-server/keybinding.ts"
import { fakeLogSlice } from "../../../core/fake-server/log.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeProjectSlice, type FakeProjectSeed } from "../../../core/fake-server/project.ts"
import { fakeServerSlice } from "../../../core/fake-server/server.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTabSlice } from "../../../core/fake-server/tab.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { fakeWorktreeSlice } from "../../../core/fake-server/worktree.ts"

export interface SessionServerOptions {
  readonly project?: FakeProjectSeed
  readonly harness?: Harness
  readonly runOptions?: HarnessRunOptions
  readonly otherHarnesses?: ReadonlyArray<{
    readonly id: Harness
    readonly runOptions: HarnessRunOptions | null
  }>
}

export const makeSessionServer = (options: SessionServerOptions = {}) => {
  const clock = makeFakeClock()
  const setting = fakeSettingSlice()
  const server = fakeServerSlice(options)
  const plugin = fakePluginSlice()
  const annotation = fakeAnnotationSlice({ clock })
  const worktree = fakeWorktreeSlice()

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
  const file = fakeFileSlice({ sessions: session.sessions })

  return composeFakeServer(
    fakeLogSlice(),
    fakeKeybindingSlice(),
    server,
    plugin,
    setting,
    project,
    tab,
    session,
    worktree,
    transcript,
    annotation,
    file,
  )
}

export type SessionServer = ReturnType<typeof makeSessionServer>

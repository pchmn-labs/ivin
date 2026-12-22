import { expect, test, vi } from "vitest"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeTabSlice } from "../../../core/fake-server/tab.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { sessionAnnotationsOf } from "../../annotation/atoms/list-annotations.ts"
import { committedBasesOf } from "../../file/atoms/committed-base.ts"
import { shownLinesOf } from "../../file/atoms/shown-lines.ts"
import { closeTabAtom } from "../../tab/atoms/close-tab.ts"
import { tabsOf } from "../../tab/atoms/list-tabs.ts"
import { subViewsOf } from "../../tab/atoms/list-sub-views.ts"
import { openTabAtom } from "../../tab/atoms/open-tab.ts"
import { fileEditOf } from "../../file/atoms/file-edit.ts"
import { baseBranchesOf } from "../../file/atoms/list-base-branches.ts"
import { noEdit } from "../../file/rules/file-edit.ts"
import { tasksOf } from "../../transcript/atoms/background-tasks.ts"
import { transcriptOf } from "../../transcript/atoms/get-items.ts"
import { pendingApprovalOf } from "../../transcript/atoms/get-pending-items.ts"
import { jumpToItemOf } from "../../transcript/atoms/jump-to-item.ts"
import { foldsOf } from "../../transcript/atoms/folds.ts"
import { jumpTargetOf } from "../../transcript/atoms/jump-target.ts"
import { emptyDraft } from "../rules/draft.ts"
import { archiveSessionAtom } from "./archive-session.ts"
import { createSessionAtom } from "./create-session.ts"
import { draftOf } from "./draft.ts"
import { recallMessageOf } from "./recall-message.ts"
import { sendFailureOf } from "./send-failure.ts"

const project = "/project"

const setup = async () => {
  const clock = makeFakeClock()
  let tab!: ReturnType<typeof fakeTabSlice>
  const projectSlice = fakeProjectSlice({ project, clock })
  const session = fakeSessionSlice({ clock, onArchive: (s) => void tab.removeTab(s) })
  tab = fakeTabSlice({ sessions: session.sessions, hasProject: projectSlice.hasProject })
  const { registry, server } = makeTestRegistry(composeFakeServer(projectSlice, session, tab))
  registry.mount(tabsOf(project).value)
  registry.mount(createSessionAtom)
  registry.mount(openTabAtom)
  registry.mount(closeTabAtom)
  registry.mount(archiveSessionAtom)
  registry.set(createSessionAtom, { projectPath: project })
  await vi.waitFor(() => expect(server.sessions.size).toBe(1))
  const sessionId = "session-1"
  registry.set(openTabAtom, { sessionId })
  await vi.waitFor(() => expect(registry.get(tabsOf(project).value).tabs).toHaveLength(1))

  const annotations = sessionAnnotationsOf(sessionId)
  const failure = { title: "Not sent", text: "", retryable: false, draft: emptyDraft }
  registry.set(sendFailureOf(sessionId), failure)
  registry.set(foldsOf(sessionId), new Map([["turn", true]]))
  registry.set(jumpTargetOf(sessionId), { itemId: "m1" })
  registry.set(shownLinesOf(sessionId, "/folder", "a.ts"), { start: 1, end: 2, request: 1 })
  registry.set(committedBasesOf(sessionId), { "": "main" })
  const files = "/folder"
  const base = { text: "a", version: "1" }
  registry.set(fileEditOf(sessionId, files, "clean.ts"), { ...noEdit, base })
  registry.set(fileEditOf(sessionId, files, "edited.ts"), { ...noEdit, base, draft: "b" })
  registry.set(transcriptOf(sessionId).place, {
    firstIndex: 3,
    atEnd: false,
    rowId: "m1",
    offset: 0,
  })
  const caches = {
    transcript: transcriptOf(sessionId),
    tasks: tasksOf(sessionId),
    approval: pendingApprovalOf(sessionId),
    jump: jumpToItemOf(sessionId),
    baseBranches: baseBranchesOf(sessionId, "repo"),
    recall: recallMessageOf(sessionId),
    subViews: subViewsOf(sessionId, files),
  }
  const forgotten = () => {
    expect(transcriptOf(sessionId)).not.toBe(caches.transcript)
    expect(tasksOf(sessionId)).not.toBe(caches.tasks)
    expect(pendingApprovalOf(sessionId)).not.toBe(caches.approval)
    expect(jumpToItemOf(sessionId)).not.toBe(caches.jump)
    expect(registry.get(transcriptOf(sessionId).place)).toBeNull()
    expect(baseBranchesOf(sessionId, "repo")).not.toBe(caches.baseBranches)
    expect(recallMessageOf(sessionId)).not.toBe(caches.recall)
    expect(subViewsOf(sessionId, files)).not.toBe(caches.subViews)
    expect(registry.get(fileEditOf(sessionId, files, "clean.ts"))).toBe(noEdit)
    expect(registry.get(sendFailureOf(sessionId))).toBeNull()
    expect(registry.get(foldsOf(sessionId)).size).toBe(0)
    expect(registry.get(jumpTargetOf(sessionId))).toBeNull()
    expect(registry.get(shownLinesOf(sessionId, "/folder", "a.ts"))).toBeUndefined()
    expect(registry.get(committedBasesOf(sessionId))).toEqual({})
    expect(sessionAnnotationsOf(sessionId)).not.toBe(annotations)
  }
  return { registry, sessionId, forgotten }
}

test("closing a session's tab drops what the window kept for it, but not a draft with text", async () => {
  const { registry, sessionId, forgotten } = await setup()
  registry.set(draftOf(sessionId), { text: "half written", images: [] })

  registry.set(closeTabAtom, { projectPath: project, sessionId })

  await vi.waitFor(() => expect(registry.get(sendFailureOf(sessionId))).toBeNull())
  forgotten()
  expect(registry.get(draftOf(sessionId)).text).toBe("half written")
  expect(registry.get(fileEditOf(sessionId, "/folder", "edited.ts")).draft).toBe("b")
})

test("archiving a session drops what the window kept for it, its draft too", async () => {
  const { registry, sessionId, forgotten } = await setup()
  registry.set(draftOf(sessionId), { text: "half written", images: [] })

  registry.set(archiveSessionAtom, { projectPath: project, sessionId })

  await vi.waitFor(() => expect(registry.get(sendFailureOf(sessionId))).toBeNull())
  forgotten()
  expect(registry.get(draftOf(sessionId))).toBe(emptyDraft)
})

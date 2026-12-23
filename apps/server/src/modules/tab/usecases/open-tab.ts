import { ProjectNotOpen } from "@ivin/contracts/project"
import { SessionNotFound } from "@ivin/contracts/session"
import { gatherGroups, putInGroup } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { checkWorkingFolder } from "../../session/usecases/check-working-folder.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { insertAfter } from "../rules/insert-after.ts"
import { listTabs } from "./list-tabs.ts"
import { publishTabEvent } from "./publish-tab-event.ts"
import { TabStore } from "./tab-store.ts"

export const openTab = (
  sessionId: string,
  {
    after,
    groupId,
  }: { readonly after?: string | undefined; readonly groupId?: string | undefined } = {},
) =>
  Effect.gen(function* () {
    const sessions = yield* SessionStore
    const store = yield* TabStore
    const projects = yield* ProjectStore
    const session = yield* sessions.findById(sessionId)
    if (!session) return yield* new SessionNotFound({ sessionId })
    const { projectPath } = session
    const open = yield* projects.listOpen
    if (!open.projects.some((project) => project.path === projectPath)) {
      return yield* new ProjectNotOpen({ path: projectPath })
    }
    yield* checkWorkingFolder(session)
    if (!(yield* store.find(sessionId))) {
      const tab = { kind: "session", sessionId, projectPath } as const
      yield* store.append(tab)
      const appended = yield* store.barOf(projectPath)
      const bar =
        after === undefined
          ? appended
          : gatherGroups({ ...appended, keys: insertAfter(appended.keys, sessionId, after) })
      const group = groupId ?? (yield* store.closedGroupOf(sessionId))
      yield* store.setBar(projectPath, group === null ? bar : putInGroup(bar, [sessionId], group))
      yield* publishTabEvent("tab.opened", tab)
    }
    yield* store.select(projectPath, { kind: "session", sessionId })
    return yield* listTabs(projectPath)
  })

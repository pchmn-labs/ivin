import { ProjectNotOpen } from "@ivin/contracts/project"
import { sameSubView, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { listTabs } from "./list-tabs.ts"
import { publishTabEvent } from "./publish-tab-event.ts"
import { TabStore } from "./tab-store.ts"

export const openPage = (projectPath: string, page: SubView) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const open = yield* (yield* ProjectStore).listOpen
    if (!open.projects.some((project) => project.path === projectPath)) {
      return yield* new ProjectNotOpen({ path: projectPath })
    }
    const tabs = yield* store.listByProject(projectPath)
    if (!tabs.some((tab) => tab.kind === "page" && sameSubView(tab.page, page))) {
      const tab = { kind: "page", page, projectPath } as const
      yield* store.append(tab)
      yield* publishTabEvent("tab.opened", tab)
    }
    yield* store.select(projectPath, { kind: "page", page })
    return yield* listTabs(projectPath)
  })

import { ProjectRpcs } from "@ivin/contracts/project"
import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { tabsOf } from "./list-tabs.ts"

export const openTabAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly after?: string | undefined
  readonly groupId?: string | undefined
}>()(
  Effect.fnUntraced(function* ({ sessionId, after, groupId }) {
    const tabClient = yield* rpcClient(TabRpcs)
    const tabs = yield* tabClient["tab.open"]({ sessionId, after, groupId })
    yield* tabsOf(tabs.projectPath).set(tabs)
    const projects = yield* projectsAtom.get
    if (projects !== null && projects.selectedPath !== tabs.projectPath) {
      const projectClient = yield* rpcClient(ProjectRpcs)
      yield* projectsAtom.set(yield* projectClient["project.select"]({ path: tabs.projectPath }))
    }
    return tabs
  }),
)

import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { projectsAtom } from "./list-projects.ts"

export const selectProjectAtom = serverRuntime.fn<string>()(
  Effect.fnUntraced(function* (path) {
    const client = yield* rpcClient(ProjectRpcs)
    const open = yield* client["project.select"]({ path })
    yield* projectsAtom.set(open)
    return open
  }),
)

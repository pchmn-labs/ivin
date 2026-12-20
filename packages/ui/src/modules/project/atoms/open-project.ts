import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { projectsAtom } from "./list-projects.ts"

export const openProjectAtom = serverRuntime.fn<{
  readonly path: string
  readonly trust?: boolean
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(ProjectRpcs)
    const open = yield* client["project.open"](input)
    yield* projectsAtom.set(open)
    return open
  }),
)

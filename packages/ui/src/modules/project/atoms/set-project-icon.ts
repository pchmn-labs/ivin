import type { ProjectIconChange } from "@ivin/contracts/project"
import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { projectsAtom } from "./list-projects.ts"

export const setProjectIconAtom = serverRuntime.fn<{
  readonly path: string
  readonly change: ProjectIconChange
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    const open = yield* client["project.setIcon"](input)
    yield* projectsAtom.set(open)
    return open
  }),
)

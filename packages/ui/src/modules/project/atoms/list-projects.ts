import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect } from "effect"
import { makeFedState } from "@ivin/state/fed-state"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const projectsAtom = makeFedState({
  initial: { projects: [], selectedPath: null },
  runtime: serverRuntime,
  load: Effect.gen(function* () {
    const client = yield* rpcClient(ProjectRpcs)
    return yield* client["project.list"]()
  }),
})

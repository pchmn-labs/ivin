import { WorktreeRpcs, type WorktreeDeletion, type WorktreeState } from "@ivin/contracts/worktree"
import { Effect, Stream } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const deleteWorktreesAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly worktrees: ReadonlyArray<WorktreeState>
  readonly onAnswer: (answer: WorktreeDeletion) => void
}>()(({ projectPath, worktrees, onAnswer }) =>
  Effect.gen(function* () {
    const client = yield* rpcClient(WorktreeRpcs)
    yield* client["worktree.delete"]({
      projectPath,
      worktrees: worktrees.map(({ path, branch, loss }) => ({ path, branch, loss })),
    }).pipe(Stream.runForEach((answer) => Effect.sync(() => onAnswer(answer))))
  }),
)

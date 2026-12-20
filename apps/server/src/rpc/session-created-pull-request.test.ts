import type { HarnessOutput } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { useClonedProject } from "./git-fixture.ts"
import { withServer } from "./test-server.ts"
import { until } from "./test-waits.ts"

const fixture = useClonedProject()

const turnCreating = (url: string): HarnessOutput[] => [
  { type: "status", status: "running", raw: null },
  { type: "pull_request_created", url },
  { type: "pull_request_created", url },
  { type: "status", status: "idle", raw: null },
]

test("a pull request the agent creates is linked to its session once, as its created subject", async () => {
  const url = "https://github.com/acme/demo/pull/42"
  const prs = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: fixture.project })
        const created = yield* client["session.create"]({ projectPath: fixture.project })
        yield* client["session.sendMessage"]({
          sessionId: created.id,
          messageId: "m1",
          text: "open a pull request",
          workingFolder: { kind: "checkout" },
        })
        const target = { _tag: "session", sessionId: created.id } as const
        return yield* until(
          client["annotation.list"]({ target, kind: "pr" }),
          (list) => list.length > 0,
        )
      }),
    { turns: [turnCreating(url)] },
  )

  expect(prs).toMatchObject([
    { ns: "ivin", kind: "pr", data: { url, relation: "created", role: "subject" } },
  ])
})

import { type AgentCommand, SessionRpcs } from "@ivin/contracts/session"
import { HarnessError, type ScriptedOptions } from "@ivin/harness"
import { Effect } from "effect"
import type { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const { withServer: withTestServer } = testServerFor(
  SessionRpcs,
  sessionHandlers,
  layerSessionServices,
)
type Client = ClientOf<typeof SessionRpcs>

const review: AgentCommand = {
  name: "review",
  description: "Reviews the branch",
  argumentHint: "[branch]",
  kind: "skill",
  source: "project",
}

const withServer = <A, E>(
  options: ScriptedOptions,
  use: (client: Client, db: DatabaseSync) => Effect.Effect<A, E>,
) => {
  const db = newDatabase()
  return withTestServer((client) => use(client, db), { db, scripted: options })
}

test("a session's agent commands are the harness's, listed in its working folder", async () => {
  const folders: string[] = []
  const listed = await withServer(
    { listCommands: (cwd) => Effect.sync(() => (folders.push(cwd), [review])) },
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        return yield* client["session.listAgentCommands"]({ sessionId: created.id })
      }),
  )

  expect(listed).toEqual([review])
  expect(folders).toEqual(["/p"])
})

test("a harness without agent commands lists none", async () => {
  const listed = await withServer({}, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      return yield* client["session.listAgentCommands"]({ sessionId: created.id })
    }),
  )

  expect(listed).toBeNull()
})

test("a harness that fails to list its commands fails with AgentCommandsNotListed", async () => {
  const error = await withServer(
    { listCommands: () => Effect.fail(new HarnessError({ message: "claude exited" })) },
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        return yield* Effect.flip(client["session.listAgentCommands"]({ sessionId: created.id }))
      }),
  )

  expect(error._tag).toBe("AgentCommandsNotListed")
})

test("an unknown session fails with SessionNotFound", async () => {
  const error = await withServer({ listCommands: () => Effect.succeed([review]) }, (client) =>
    Effect.flip(client["session.listAgentCommands"]({ sessionId: "nope" })),
  )

  expect(error._tag).toBe("SessionNotFound")
})

test("a folder the user no longer trusts is not asked, and fails with AgentCommandsNotListed", async () => {
  const folders: string[] = []
  const error = await withServer(
    { listCommands: (cwd) => Effect.sync(() => (folders.push(cwd), [review])) },
    (client, db) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        db.prepare("DELETE FROM trusted_projects").run()
        return yield* Effect.flip(client["session.listAgentCommands"]({ sessionId: created.id }))
      }),
  )

  expect(error._tag).toBe("AgentCommandsNotListed")
  expect(folders).toEqual([])
})

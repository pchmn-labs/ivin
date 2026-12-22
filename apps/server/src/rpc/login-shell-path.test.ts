import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { WorktreeRpcs } from "@ivin/contracts/worktree"
import { layerScripted } from "@ivin/harness"
import { Deferred, Effect, Fiber, Layer } from "effect"
import { execFileSync } from "node:child_process"
import { mkdtempSync, realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { expect, test, vi } from "vitest"
import { runMigrations } from "../shared/adapters/migrations.ts"
import {
  layerHarnessAfterLoginShellPath,
  LoginShellPath,
} from "../shared/usecases/login-shell-path.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { worktreeHandlers } from "./handlers/worktree.ts"
import { type ClientOf, testServerFor } from "./test-server.ts"
import { trustEveryFolder } from "./trust-every-folder.ts"

// Real git: about 300 ms alone.
vi.setConfig({ testTimeout: 3000 })

const LoginShellRpcs = SessionRpcs.merge(TabRpcs, TranscriptRpcs, WorktreeRpcs)
type Client = ClientOf<typeof LoginShellRpcs>
const { makeClient, serverLayer } = testServerFor(
  LoginShellRpcs,
  Layer.mergeAll(sessionHandlers, tabHandlers, transcriptHandlers, worktreeHandlers),
  layerTabServices,
)

const withServer = <A, E>(
  db: DatabaseSync,
  loginShellPath: Layer.Layer<never>,
  use: (client: Client) => Effect.Effect<A, E>,
) =>
  Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap(use),
      Effect.provide(
        serverLayer({
          db,
          harnesses: [
            layerHarnessAfterLoginShellPath(
              layerScripted([[{ type: "status", status: "idle", raw: null }]]),
            ),
          ],
        }).pipe(Layer.provide(loginShellPath)),
      ),
      Effect.scoped,
    ),
  )

test("only git commands and agent starts wait for the login shell's PATH", async () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  trustEveryFolder(db)
  const project = realpathSync(mkdtempSync(join(tmpdir(), "ivin-login-shell-")))
  execFileSync("git", ["init", "--quiet", "-b", "main"], { cwd: project })

  const session = await withServer(db, Layer.empty, (client) =>
    client["session.create"]({ projectPath: project }),
  )

  let asked = 0
  const gate = Effect.runSync(Deferred.make<void>())
  const pathRead = Layer.succeed(LoginShellPath)({
    ready: Effect.sync(() => asked++).pipe(Effect.andThen(Deferred.await(gate)), Effect.as(null)),
  })

  const { unblocked, askedByThose, answered } = await withServer(db, pathRead, (client) =>
    Effect.gen(function* () {
      const unblocked = {
        sessions: yield* client["session.list"]({ projectPath: project }),
        tabs: yield* client["tab.list"]({ projectPath: project }),
        items: yield* client["transcript.getItems"]({
          sessionId: session.id,
          position: null,
          before: 100,
          after: 100,
        }),
      }
      const askedByThose = asked

      const listing = yield* client["worktree.list"]({ projectPath: project }).pipe(
        Effect.forkChild,
      )
      const sending = yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "go",
      }).pipe(Effect.forkChild)

      // Each reaches the read before doing anything, and neither can end before it does.
      yield* Effect.promise(() => expect.poll(() => asked).toBe(2))
      expect(listing.pollUnsafe()).toBeUndefined()
      expect(sending.pollUnsafe()).toBeUndefined()

      yield* Deferred.succeed(gate, undefined)
      yield* Fiber.join(listing)
      yield* Fiber.join(sending)
      return { unblocked, askedByThose, answered: true }
    }),
  )

  expect(unblocked.sessions).toHaveLength(1)
  expect(unblocked.tabs).toBeDefined()
  expect(unblocked.items.items).toEqual([])
  expect(askedByThose).toBe(0)
  expect(answered).toBe(true)
})

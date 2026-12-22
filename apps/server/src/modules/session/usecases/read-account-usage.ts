import { AccountUsageNotRead, SessionNotFound } from "@ivin/contracts/session"
import type { Session } from "@ivin/contracts/session"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import { HarnessError, Harnesses } from "@ivin/harness"
import { Deferred, Duration, Effect, Fiber, Stream } from "effect"
import { logError } from "../../log/usecases/log-error.ts"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { projectTrusted } from "../../project/usecases/project-trusted.ts"
import { checkoutStart } from "../../worktree/rules/workspace-folder.ts"
import { runOptionsOf } from "../rules/run-options.ts"
import { SessionStore } from "./session-store.ts"

export const ACCOUNT_USAGE_TIMEOUT = Duration.seconds(30)

const projectFolder = (session: Session) =>
  Effect.gen(function* () {
    if (!isWorkspaceFile(session.projectPath)) return session.projectPath
    const folders = (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []
    return checkoutStart(folders)?.cwd ?? null
  })

const turnEnded = (output: HarnessOutput) => output.type === "status" && output.status === "idle"

const answerText = (outputs: Iterable<HarnessOutput>) => {
  const texts: string[] = []
  for (const output of outputs) {
    if (output.type === "error") return Effect.fail(new HarnessError({ message: output.message }))
    if (output.type === "assistant_text" && output.parentToolCallId === undefined)
      texts.push(output.text)
  }
  const text = texts.join("\n\n").trim()
  return text === ""
    ? Effect.fail(new HarnessError({ message: "The agent gave no answer to /usage" }))
    : Effect.succeed(text)
}

// The usage is the account's, so concurrent reads for one harness share one process.
const reading = new Map<string, Deferred.Deferred<string, AccountUsageNotRead>>()

// Uninterruptible until the read is forked: a Deferred left in the map would never complete.
const readOnce = <R>(harness: string, read: Effect.Effect<string, AccountUsageNotRead, R>) =>
  Effect.uninterruptible(
    Effect.gen(function* () {
      const running = reading.get(harness)
      if (running !== undefined) return running
      const deferred = Deferred.makeUnsafe<string, AccountUsageNotRead>()
      reading.set(harness, deferred)
      // Detached, so a caller that gives up does not stop the read the others wait for.
      // Interruptible again, or the read's own timeout could not stop it.
      yield* Effect.interruptible(read).pipe(
        Effect.onExit((exit) =>
          Effect.suspend(() => {
            reading.delete(harness)
            return Deferred.done(deferred, exit)
          }),
        ),
        Effect.forkDetach,
      )
      return deferred
    }),
  ).pipe(Effect.flatMap(Deferred.await))

export const readAccountUsage = (sessionId: string, timeout = ACCOUNT_USAGE_TIMEOUT) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (!session) return yield* new SessionNotFound({ sessionId })
    const failed = new AccountUsageNotRead({ sessionId, reason: "failed" })
    const harnesses = yield* Harnesses
    const provider = harnesses.of(session.harness)
    if (provider === null || !(yield* harnesses.installed(provider))) return yield* failed
    const cwd = yield* projectFolder(session)
    if (cwd === null || !(yield* projectTrusted(session.projectPath))) return yield* failed

    const answer = Effect.gen(function* () {
      const run = yield* provider.start({
        // Not the session's id: the process must not reach the session through `ivin`.
        sessionId: `usage-${crypto.randomUUID()}`,
        cwd,
        extraDirectories: [],
        options: runOptionsOf(session),
        providerSessionId: null,
        promptSuggestions: false,
        thinkingText: false,
        persist: false,
      })
      const outputs = yield* run.events.pipe(
        Stream.takeUntil(turnEnded),
        Stream.runCollect,
        Effect.forkScoped,
      )
      yield* run.send({ id: crypto.randomUUID(), text: "/usage", images: [] })
      return yield* answerText(yield* Fiber.join(outputs))
    }).pipe(Effect.scoped)

    const read = answer.pipe(
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () => Effect.fail(new AccountUsageNotRead({ sessionId, reason: "timeout" })),
      }),
      Effect.tapError((error) => logError("session.readAccountUsage", error)),
      Effect.catchTag("HarnessError", () => Effect.fail(failed)),
    )
    return yield* readOnce(session.harness, read).pipe(
      Effect.mapError(({ reason }) => new AccountUsageNotRead({ sessionId, reason })),
    )
  })

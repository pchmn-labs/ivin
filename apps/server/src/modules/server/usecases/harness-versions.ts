import type { Harness } from "@ivin/contracts/harness"
import type { HarnessVersion } from "@ivin/contracts/server"
import { compareVersions } from "@ivin/contracts/version"
import { Harnesses, type Provider } from "@ivin/harness"
import { Context, type Duration, Effect, Layer, Schedule, Semaphore, SubscriptionRef } from "effect"
import type { Stream } from "effect"
import { logFailure } from "../../log/usecases/log-error.ts"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"

type Versions = ReadonlyArray<HarnessVersion>

export class HarnessVersions extends Context.Service<
  HarnessVersions,
  {
    // The versions known now, then each change.
    readonly changes: Stream.Stream<Versions>
    // Reads the installed versions again and sends no request.
    readonly readInstalled: Effect.Effect<Versions>
    // What the user asks for: a latest version that cannot be read is a failure they see.
    readonly check: Effect.Effect<Versions>
    // Sends no request while the user turned automatic checks off, and keeps its failures to the log.
    readonly checkAutomatically: Effect.Effect<Versions>
    // Never returns: run it forked, once the window is shown.
    readonly checkRegularly: (options: {
      readonly firstAfter: Duration.Input
      readonly every: Duration.Input
    }) => Effect.Effect<never>
    // Returns once the update started. It outlives a window reload, not the server.
    readonly update: (harness: Harness) => Effect.Effect<void>
  }
>()("ivin/server/HarnessVersions") {}

export const layerHarnessVersions = Layer.effect(HarnessVersions)(
  Effect.gen(function* () {
    const { providers } = yield* Harnesses
    const settings = yield* CurrentSettings
    const scope = yield* Effect.scope
    const versions = yield* SubscriptionRef.make<Versions>(
      providers.map(({ id }) => ({
        harness: id,
        installed: null,
        available: null,
        updating: false,
        failure: null,
      })),
    )
    const latest = new Map<Harness, string>()
    // A check never reads a program that its update is replacing.
    const locks = new Map(providers.map(({ id }) => [id, Semaphore.makeUnsafe(1)]))

    const of = (harness: Harness) =>
      Effect.map(SubscriptionRef.get(versions), (all) => all.find((v) => v.harness === harness))
    const patch = (harness: Harness, change: Partial<HarnessVersion>) =>
      SubscriptionRef.update(versions, (all) =>
        all.map((version) => (version.harness === harness ? { ...version, ...change } : version)),
      )
    const newerThan = (harness: Harness, installed: string | null) => {
      const version = latest.get(harness)
      return installed !== null &&
        version !== undefined &&
        compareVersions(version, installed) === 1
        ? version
        : null
    }

    const installedVersion = ({ id, program, updates }: Provider) =>
      Effect.gen(function* () {
        const found = yield* program
        if (updates === null || found === null || found.path === null)
          return { found: false } as const
        const version = yield* updates.installedVersion.pipe(
          Effect.tapCause((cause) => logFailure(`read the installed version of ${id}`, cause)),
          Effect.orElseSucceed(() => null),
        )
        return { found: true, version, updates } as const
      })

    const checkOne = (provider: Provider, ask: "user" | "automatic" | "installedOnly") =>
      Effect.gen(function* () {
        const { id } = provider
        const read = yield* installedVersion(provider)
        if (!read.found)
          return yield* patch(id, { installed: null, available: null, failure: null })
        const { version: installed, updates } = read
        let failure: HarnessVersion["failure"] = installed === null ? "read" : null
        if (installed !== null && ask !== "installedOnly") {
          const answer = yield* updates.latestVersion(installed).pipe(
            Effect.tapCause((cause) => logFailure(`read the latest version of ${id}`, cause)),
            Effect.orElseSucceed(() => null),
          )
          if (answer === null) failure = "check"
          else latest.set(id, answer)
        }
        const available = newerThan(id, installed)
        const before = (yield* of(id))?.failure
        const updateFailure = before === "update" || before === "unchanged" ? before : null
        yield* patch(id, {
          installed,
          available,
          failure: ask === "user" ? failure : available === null ? null : updateFailure,
        })
      })

    const checkAll = (ask: "user" | "automatic" | "installedOnly") =>
      Effect.forEach(
        providers,
        (provider) =>
          Effect.gen(function* () {
            if ((yield* of(provider.id))?.updating) return
            yield* locks.get(provider.id)!.withPermits(1)(checkOne(provider, ask))
          }),
        { concurrency: "unbounded", discard: true },
      ).pipe(Effect.andThen(SubscriptionRef.get(versions)))

    const checkAutomatically = Effect.flatMap(settings.get, ({ updates }) =>
      checkAll(updates.automaticCheck ? "automatic" : "installedOnly"),
    )

    const runUpdate = (provider: Provider) =>
      Effect.gen(function* () {
        const { id, updates } = provider
        if (updates === null) return
        const before = (yield* of(id))?.installed
        const succeeded = yield* updates.update.pipe(
          Effect.as(true),
          Effect.tapCause((cause) => logFailure(`update ${id}`, cause)),
          Effect.orElseSucceed(() => false),
        )
        const read = yield* installedVersion(provider)
        const installed = read.found ? read.version : null
        const available = newerThan(id, installed)
        yield* patch(id, {
          installed,
          available,
          failure:
            !succeeded || installed === null
              ? "update"
              : available !== null && installed === before
                ? "unchanged"
                : null,
        })
      })

    return {
      changes: SubscriptionRef.changes(versions),
      readInstalled: checkAll("installedOnly"),
      check: checkAll("user"),
      checkAutomatically,
      checkRegularly: ({ firstAfter, every }) =>
        Effect.sleep(firstAfter).pipe(
          Effect.andThen(checkAutomatically.pipe(Effect.repeat(Schedule.spaced(every)))),
          Effect.andThen(Effect.never),
        ),
      update: (harness) =>
        Effect.gen(function* () {
          const provider = providers.find(({ id }) => id === harness)
          if (provider === undefined || (yield* of(harness))?.updating) return
          yield* patch(harness, { updating: true, failure: null })
          yield* locks
            .get(harness)!
            .withPermits(1)(runUpdate(provider))
            .pipe(Effect.ensuring(patch(harness, { updating: false })), Effect.forkIn(scope))
        }),
    }
  }),
)

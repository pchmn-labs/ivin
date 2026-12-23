import {
  type Harness,
  noRunDefaults,
  type ProjectDefaults,
  type RunDefaults,
  UserHarness,
} from "@ivin/contracts/harness"
import { HarnessNotInstalled, type Session } from "@ivin/contracts/session"
import type { Settings } from "@ivin/contracts/setting"
import { Harnesses, type Provider } from "@ivin/harness"
import { Effect, Schema } from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { newSessionHarness, newSessionRunOptions } from "../rules/run-options.ts"

const runDefaultsOf = (
  defaults: Settings | ProjectDefaults["runOptions"],
  harness: Harness,
): RunDefaults => (Schema.is(UserHarness)(harness) ? defaults[harness] : noRunDefaults)

// The provider a send runs on; refused when its program is missing, before any provider work.
export const installedProvider = (session: Pick<Session, "id" | "harness">) =>
  Effect.gen(function* () {
    const provider = (yield* Harnesses).of(session.harness)
    const program = provider === null ? null : yield* provider.program
    if (provider === null || (program !== null && program.path === null)) {
      return yield* new HarnessNotInstalled({
        sessionId: session.id,
        harness: session.harness,
        program: program?.name ?? null,
      })
    }
    return provider
  })

export const newSessionProvider = (projectPath: string | null) =>
  Effect.gen(function* () {
    const harnesses = yield* Harnesses
    const { agents } = yield* (yield* CurrentSettings).get
    const project =
      projectPath === null ? null : (yield* (yield* ProjectStore).defaults(projectPath)).harness
    const installed = yield* Effect.filter(harnesses.providers, harnesses.installed, {
      concurrency: "unbounded",
    })
    const chosen = newSessionHarness(
      harnesses.providers.map(({ id }) => id),
      installed.map(({ id }) => id),
      project ?? agents.defaultHarness,
    )
    const provider = chosen === undefined ? null : harnesses.of(chosen)
    return provider ?? (yield* Effect.die("the server runs no harness"))
  })

export const runDefaultsFor = (projectPath: string, provider: Provider) =>
  Effect.gen(function* () {
    const settings = yield* (yield* CurrentSettings).get
    const project = yield* (yield* ProjectStore).defaults(projectPath)
    return [runDefaultsOf(project.runOptions, provider.id), runDefaultsOf(settings, provider.id)]
  })

export const newSessionRunOptionsOf = (projectPath: string, provider: Provider) =>
  Effect.gen(function* () {
    const defaults = yield* runDefaultsFor(projectPath, provider)
    return newSessionRunOptions(yield* provider.runOptions, defaults)
  })

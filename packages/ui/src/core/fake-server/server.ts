import { Effect, SubscriptionRef } from "effect"
import type { KeybindingsFileProblem } from "@ivin/contracts/keybinding"
import { ServerRpcs, type HarnessProgram, type HarnessVersion } from "@ivin/contracts/server"
import type { Harness, HarnessRunOptions } from "@ivin/contracts/session"
import type { SettingsFileProblem } from "@ivin/contracts/setting"
import { fakeRunOptions } from "./run-options.ts"

export interface FakeServerOptions {
  readonly harness?: Harness
  readonly runOptions?: HarnessRunOptions
  // Other harnesses the server runs, after `harness`; a null `runOptions` is one not installed.
  readonly otherHarnesses?: ReadonlyArray<{
    readonly id: Harness
    readonly runOptions: HarnessRunOptions | null
  }>
  readonly settingsProblem?: () => SettingsFileProblem | null
  readonly keybindingsProblem?: () => KeybindingsFileProblem | null
}

export const fakeServerSlice = (options: FakeServerOptions = {}) => {
  const harness = options.harness ?? "claude"
  const runOptions = options.runOptions ?? fakeRunOptions
  const harnesses = [{ id: harness, runOptions }, ...(options.otherHarnesses ?? [])]
  const programs = new Map<Harness, HarnessProgram | null>()
  const versions = Effect.runSync(SubscriptionRef.make<ReadonlyArray<HarnessVersion>>([]))
  const updated: Harness[] = []
  const checks = { count: 0, answer: null as ReadonlyArray<HarnessVersion> | null }
  const handlers = ServerRpcs.of({
    "server.getVersion": () => Effect.succeed({ version: "0.0.0" }),
    "server.listHarnesses": () =>
      Effect.sync(() => ({
        harnesses: harnesses.map((offered) => ({
          id: offered.id,
          program: programs.has(offered.id)
            ? (programs.get(offered.id) ?? null)
            : offered.runOptions === null
              ? { name: offered.id, path: null, install: `install ${offered.id}` }
              : null,
        })),
        default: harness,
      })),
    "server.getRunOptions": ({ harness: asked }: { harness: Harness }) =>
      Effect.succeed(harnesses.find(({ id }) => id === asked)?.runOptions ?? null),
    "server.getHomeFolder": () => Effect.succeed({ path: "/Users/me" }),
    "server.watchHarnessVersions": () => SubscriptionRef.changes(versions),
    "server.readHarnessVersions": () => SubscriptionRef.get(versions),
    "server.checkHarnessUpdates": () =>
      Effect.gen(function* () {
        checks.count++
        if (checks.answer !== null) yield* SubscriptionRef.set(versions, checks.answer)
        return yield* SubscriptionRef.get(versions)
      }),
    "server.updateHarness": ({ harness: asked }: { harness: Harness }) =>
      Effect.sync(() => void updated.push(asked)),
    "server.doctor": () =>
      Effect.sync(() => ({
        version: "0.0.0",
        settings: { path: "~/.ivin/settings.json", problem: options.settingsProblem?.() ?? null },
        keybindings: {
          path: "~/.ivin/keybindings.json",
          problem: options.keybindingsProblem?.() ?? null,
        },
        harnesses: [{ id: harness, program: null }],
        versions: [],
        skills: [],
      })),
  })
  return {
    group: ServerRpcs,
    handlers,
    controls: {
      // What `server.listHarnesses` finds for a harness, in place of what its `runOptions` imply.
      programs,
      setHarnessVersions: (next: ReadonlyArray<HarnessVersion>) =>
        Effect.runSync(SubscriptionRef.set(versions, next)),
      // The harnesses `server.updateHarness` was called for.
      updatedHarnesses: updated,
      // `answer` replaces the versions at the next `server.checkHarnessUpdates`.
      harnessChecks: checks,
    },
  }
}

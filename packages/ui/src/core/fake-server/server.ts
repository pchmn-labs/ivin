import { Effect } from "effect"
import type { HarnessProgram } from "@ivin/contracts/server"
import type { ErrorReport } from "@ivin/contracts/log"
import type { Harness } from "@ivin/contracts/session"
import type { FakeState, RpcHandlers } from "./state.ts"
import type { FakeOnboarding, FakeShell } from "./types.ts"

export const makeServer = (state: FakeState) => {
  const { harness, harnesses } = state
  const programs = new Map<Harness, HarnessProgram | null>()
  const onboarding: FakeOnboarding = {
    due: false,
    finishCalls: 0,
  }
  const shell: FakeShell = {
    installed: null,
    nextInstall: { folder: "/usr/local/bin", path: "/usr/local/bin/ivin", onPath: true },
  }
  const errorReports: Array<ErrorReport> = []
  const handlers = {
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
    "server.doctor": () =>
      Effect.sync(() => ({
        version: "0.0.0",
        settings: { path: "~/.ivin/settings.json", problem: state.userSettings.problem },
        keybindings: { path: "~/.ivin/keybindings.json", problem: state.userKeybindings.problem },
        harnesses: [{ id: harness, program: null }],
        skills: [],
      })),
    "onboarding.get": () => Effect.sync(() => ({ due: onboarding.due })),
    "onboarding.finish": () =>
      Effect.sync(() => {
        onboarding.finishCalls++
        onboarding.due = false
      }),
    "log.writeError": (report: ErrorReport) => Effect.sync(() => void errorReports.push(report)),
    "cli.getShellInstall": () => Effect.sync(() => shell.installed),
    "cli.installInShell": () =>
      Effect.suspend(() => {
        const next = shell.nextInstall
        if ("_tag" in next) return Effect.fail(next)
        shell.installed = next
        return Effect.succeed(next)
      }),
  } satisfies Partial<RpcHandlers>
  return { handlers, controls: { errorReports, programs, onboarding, shell } }
}

import { Effect, PubSub, Stream } from "effect"
import { CommandNotFound } from "@ivin/contracts/plugin"
import {
  MiniAppNotFound,
  MiniAppNotTrusted,
  MiniAppRpcs,
  type MiniAppOutput,
  type MiniApps,
  type MiniAppRun,
} from "@ivin/contracts/mini-app"

export interface FakeMiniApps {
  // What `miniApp.watch` streams; setting it streams the change.
  set: (listing: MiniApps) => void
  // What `miniApp.attach` holds now, by "<appId>\0<folder>\0<projectPath>"; a user mini-app's by the project its run acts in.
  readonly held: Map<string, number>
  // Streams output to the run's watchers and keeps it for the next one's snapshot.
  readonly output: (appId: string, data: string, folder?: string, projectPath?: string) => void
  readonly calls: Array<{
    readonly call: "start" | "stop" | "restart" | "trust" | "startEdit"
    readonly appId: string
    readonly folder?: string
    readonly hash?: string
    readonly sessionId?: string
  }>
}

type AttachedRuns = Stream.Stream<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted>

export const fakeMiniAppSlice = () => {
  let miniAppListing: MiniApps = { apps: [], invalid: [] }
  const miniAppChanges = Effect.runSync(PubSub.unbounded<void>())
  const miniAppOutputs = new Map<string, string>()
  const miniAppOutputEvents = Effect.runSync(
    PubSub.unbounded<{ key: string; event: MiniAppOutput }>(),
  )
  const miniAppKey = (appId: string, folder: string | undefined, projectPath?: string) =>
    `${appId}\0${folder ?? ""}\0${projectPath ?? ""}`
  // As the server: the run acting in `projectPath`, else the one acting in no project.
  const miniAppRunOf = (
    appId: string,
    folder: string | undefined,
    projectPath?: string,
  ): MiniAppRun | undefined => {
    const runs =
      miniAppListing.apps
        .find((app) => app.id === appId)
        ?.runs.filter((run) => folder === undefined || run.folder === folder) ?? []
    return (
      runs.find((run) => projectPath !== undefined && run.projectPath === projectPath) ??
      runs.find((run) => run.projectPath === null) ??
      runs[0]
    )
  }
  const miniApps: FakeMiniApps = {
    set: (listing) => {
      miniAppListing = listing
      Effect.runSync(PubSub.publish(miniAppChanges, undefined))
    },
    held: new Map(),
    output: (appId, data, folder, projectPath) => {
      const key = miniAppKey(appId, folder, projectPath)
      miniAppOutputs.set(key, (miniAppOutputs.get(key) ?? "") + data)
      const event: MiniAppOutput = { _tag: "data", data }
      Effect.runSync(PubSub.publish(miniAppOutputEvents, { key, event }))
    },
    calls: [],
  }
  const handlers = MiniAppRpcs.of({
    "miniApp.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(miniAppChanges), (subscription) =>
          Stream.suspend(() => Stream.make(miniAppListing)).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(Stream.map(() => miniAppListing)),
            ),
          ),
        ),
      ),
    "miniApp.list": () => Effect.succeed(miniAppListing),
    "miniApp.appsFolder": () => Effect.succeed(null),
    "miniApp.commands": () => Stream.never,
    "miniApp.windowRequests": () => Stream.never,
    "miniApp.runCommand": ({ command }: { command: string }) =>
      Effect.fail(new CommandNotFound({ command })),
    "miniApp.setTheme": () => Effect.void,
    "miniApp.start": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Effect.suspend(() => {
        miniApps.calls.push({ call: "start", appId, ...(folder !== undefined && { folder }) })
        const run = miniAppRunOf(appId, folder, projectPath)
        return run === undefined ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(run)
      }),
    "miniApp.stop": ({ appId, folder }: { appId: string; folder?: string }) =>
      Effect.sync(() => {
        miniApps.calls.push({ call: "stop", appId, ...(folder !== undefined && { folder }) })
      }),
    "miniApp.restart": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Effect.suspend(() => {
        miniApps.calls.push({ call: "restart", appId, ...(folder !== undefined && { folder }) })
        const run = miniAppRunOf(appId, folder, projectPath)
        return run === undefined ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(run)
      }),
    "miniApp.attach": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(miniAppChanges), (subscription): AttachedRuns => {
          const app = miniAppListing.apps.find((candidate) => candidate.id === appId)
          if (app === undefined) return Stream.fail(new MiniAppNotFound({ appId }))
          if (app.trust !== "trusted") return Stream.fail(new MiniAppNotTrusted({ appId }))
          // As the server: a user mini-app's attach keeps the run its `display` gave when it began.
          const actsIn =
            app.scope === "user" && app.display === "background" ? undefined : projectPath
          const key = miniAppKey(appId, folder, actsIn)
          const runs = Stream.suspend(() => {
            const run =
              app.scope === "user"
                ? miniAppListing.apps
                    .find((candidate) => candidate.id === appId)
                    ?.runs.find(
                      (one) =>
                        (folder === undefined || one.folder === folder) &&
                        one.projectPath === (actsIn ?? null),
                    )
                : miniAppRunOf(appId, folder, projectPath)
            return Stream.make(
              run ?? {
                folder: folder ?? appId,
                projectPath: actsIn ?? null,
                sessionId: null,
                state: { _tag: "stopped" as const },
              },
            )
          })
          return runs.pipe(
            Stream.concat(Stream.fromSubscription(subscription).pipe(Stream.flatMap(() => runs))),
            Stream.ensuring(
              Effect.sync(() => void miniApps.held.set(key, (miniApps.held.get(key) ?? 1) - 1)),
            ),
            Stream.onStart(
              Effect.sync(() => void miniApps.held.set(key, (miniApps.held.get(key) ?? 0) + 1)),
            ),
          )
        }),
      ),
    "miniApp.output": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(miniAppOutputEvents), (subscription) => {
          const key = miniAppKey(appId, folder, projectPath)
          return Stream.suspend(() =>
            Stream.make({ _tag: "reset" as const, data: miniAppOutputs.get(key) ?? "" }),
          ).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter((entry) => entry.key === key),
                Stream.map(({ event }) => event),
              ),
            ),
          )
        }),
      ),
    "miniApp.trust": ({ appId, hash }: { appId: string; hash: string }) =>
      Effect.sync(() => void miniApps.calls.push({ call: "trust", appId, hash })),
    "miniApp.startEdit": ({ appId, sessionId }: { appId: string; sessionId: string }) =>
      Effect.suspend(() => {
        miniApps.calls.push({ call: "startEdit", appId, sessionId })
        const run = miniAppRunOf(appId, undefined)
        return run === undefined ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(run)
      }),
  })
  return { group: MiniAppRpcs, handlers, controls: { miniApps } }
}

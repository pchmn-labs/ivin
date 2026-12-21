import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { PluginRpcs } from "@ivin/contracts/plugin"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { SettingRpcs } from "@ivin/contracts/setting"
import { TabRpcs } from "@ivin/contracts/tab"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import type { layerScripted, ScriptedElement } from "@ivin/harness"
import { Duration, Effect, Layer } from "effect"
import { DatabaseSync } from "node:sqlite"
import { inject } from "vitest"
import type {} from "../../../../tools/test-setup/cli-global-setup.ts"
import { layerChildPluginHost } from "../modules/plugin/adapters/child-plugin-host.ts"
import { layerFsBuiltinPlugins } from "../modules/plugin/adapters/fs-builtin-plugins.ts"
import { layerFsUserPlugins } from "../modules/plugin/adapters/fs-user-plugins.ts"
import {
  defaultPluginHostTimings,
  runPluginHost,
} from "../modules/plugin/usecases/run-plugin-host.ts"
import {
  layerNoWebPageDriver,
  type WebPageDriver,
} from "../modules/plugin/usecases/web-page-driver.ts"
import { watchPluginFolders } from "../modules/plugin/usecases/watch-plugin-folders.ts"
import { runMigrations } from "../shared/adapters/migrations.ts"
import { annotationHandlers } from "./handlers/annotation.ts"
import { pluginHandlers } from "./handlers/plugin.ts"
import { layerProjectServices, projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { settingHandlers } from "./handlers/setting.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { layerPluginProjects } from "./plugin-projects.ts"
import { layerPluginServices } from "./plugin-services.ts"
import { layerPluginSettingDeclarations } from "./plugin-setting-declarations.ts"
import { type ClientOf, testServerFor } from "./test-server.ts"

export const hostEntry = inject("pluginHostEntry")

const PluginCtxRpcs = PluginRpcs.merge(
  SessionRpcs,
  ProjectRpcs,
  TabRpcs,
  AnnotationRpcs,
  SettingRpcs,
  TranscriptRpcs,
)

export type PluginCtxClient = ClientOf<typeof PluginCtxRpcs>

const layerPluginCtxServicesWith = (
  webPageDriver: Layer.Layer<WebPageDriver> = layerNoWebPageDriver,
) =>
  layerPluginServices.pipe(
    Layer.provideMerge(Layer.merge(layerTabServices, webPageDriver)),
    Layer.provideMerge(layerPluginSettingDeclarations),
    Layer.provideMerge(layerPluginProjects),
    Layer.provideMerge(layerProjectServices),
  )

const serverFor = (webPageDriver?: Layer.Layer<WebPageDriver>) =>
  testServerFor(
    PluginCtxRpcs,
    Layer.mergeAll(
      pluginHandlers,
      sessionHandlers,
      projectHandlers,
      tabHandlers,
      annotationHandlers,
      settingHandlers,
      transcriptHandlers,
    ),
    layerPluginCtxServicesWith(webPageDriver),
  )

export interface PluginServerOptions {
  // The database file, kept by a test that starts a second server on the same data.
  readonly database?: string
  readonly scripted?: Parameters<typeof layerScripted>[1]
  // The folder of the app's prebuilt plugins.
  readonly builtins?: string
  readonly turns?: readonly (readonly ScriptedElement[])[]
  // Project folders to trust, as the user would by opening them.
  readonly trusted?: ReadonlyArray<string>
  readonly safe?: boolean
  readonly watchFolders?: boolean
  readonly webPageDriver?: Layer.Layer<WebPageDriver>
}

// A server whose plugin host runs the server halves of the plugins in `home`.
export const withPluginServer = <A, E>(
  home: string,
  use: (client: PluginCtxClient) => Effect.Effect<A, E>,
  {
    database = ":memory:",
    scripted,
    turns = [],
    builtins,
    trusted = [],
    safe = false,
    watchFolders = false,
    webPageDriver,
  }: PluginServerOptions = {},
) => {
  const { makeClient, serverLayer } = serverFor(webPageDriver)
  const db = new DatabaseSync(database)
  Effect.runSync(runMigrations(db))
  for (const folder of ["/", ...trusted]) {
    db.prepare("INSERT OR IGNORE INTO trusted_projects (path) VALUES (?)").run(folder)
  }
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* Effect.forkScoped(
        runPluginHost({
          ...defaultPluginHostTimings,
          heartbeatEvery: Duration.millis(100),
          heartbeatTimeout: Duration.seconds(5),
          restartDelay: Duration.millis(10),
        }),
      )
      if (watchFolders) yield* Effect.forkScoped(watchPluginFolders)
      const client = yield* makeClient()
      return yield* use(client)
    }).pipe(
      Effect.provide(
        serverLayer({ db, turns, ...(scripted === undefined ? {} : { scripted }) }).pipe(
          Layer.provideMerge(layerFsUserPlugins(home, undefined, undefined, { safe })),
          Layer.provideMerge(layerChildPluginHost(process.execPath, hostEntry)),
          Layer.provideMerge(
            builtins === undefined ? Layer.empty : layerFsBuiltinPlugins(builtins),
          ),
        ),
      ),
      Effect.scoped,
    ),
  ).finally(() => db.close())
}

import { Effect, Layer, type Scope } from "effect"
import { type Rpc, type RpcClient, type RpcGroup, RpcTest } from "effect/rpc"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { layerKeybindingsFileOf } from "../modules/keybinding/usecases/keybindings-file.ts"
import { ProjectIconFolder } from "../modules/project/usecases/project-icon-files.ts"
import { WorkingFolderRoot } from "../modules/project/usecases/working-folder-root.ts"
import { layerFsSessionRecordings } from "../modules/session/adapters/fs-session-recordings.ts"
import { ServerInfo } from "../modules/server/usecases/server-info.ts"
import { layerSettingsFileOf } from "../modules/setting/usecases/settings-file.ts"
import { FileFolder } from "../modules/transcript/usecases/file-folder.ts"
import { ImageFolder } from "../modules/transcript/usecases/image-folder.ts"
import { Database } from "../shared/adapters/database.ts"
import { runMigrations } from "../shared/adapters/migrations.ts"
import { testServerInfo } from "./test-server-info.ts"
import { trustEveryFolder } from "./trust-every-folder.ts"

// Kept by a test that starts a second server on the same data, as a restart does.
export const newDatabase = ({ trusted = true }: { trusted?: boolean } = {}) => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  if (trusted) trustEveryFolder(db)
  return db
}

export interface BaseServerOptions<Services = never> {
  readonly db?: DatabaseSync
  readonly settings?: ReadonlyArray<string | null>
  readonly keybindings?: ReadonlyArray<string | null>
  readonly fileFolder?: string
  readonly imageFolder?: string
  readonly projectIconFolder?: string
  readonly workingFolderRoot?: string
  readonly recordingFolder?: string
  readonly services?: Services
}

export const layerTestInfra = ({
  db = newDatabase(),
  settings = [],
  keybindings = [],
  imageFolder = mkdtempSync(join(tmpdir(), "ivin-images-")),
  fileFolder = mkdtempSync(join(tmpdir(), "ivin-files-")),
  projectIconFolder = mkdtempSync(join(tmpdir(), "ivin-project-icons-")),
  workingFolderRoot = mkdtempSync(join(tmpdir(), "ivin-worktrees-")),
  recordingFolder = mkdtempSync(join(tmpdir(), "ivin-recordings-")),
}: Omit<BaseServerOptions, "services"> = {}) =>
  Layer.mergeAll(
    Layer.succeed(ServerInfo)(testServerInfo),
    Layer.succeed(Database)(db),
    Layer.succeed(ImageFolder)({ path: imageFolder }),
    Layer.succeed(FileFolder)({ path: fileFolder }),
    Layer.succeed(ProjectIconFolder)({ path: projectIconFolder }),
    Layer.succeed(WorkingFolderRoot)({ path: workingFolderRoot }),
    layerFsSessionRecordings(recordingFolder),
    layerKeybindingsFileOf(keybindings),
    layerSettingsFileOf(settings),
  )

export type ClientOf<G extends RpcGroup.Any> = RpcClient.RpcClient<RpcGroup.Rpcs<G>>

// Builds a test server without `@ivin/harness`, for domains that do not run agents.
export const testBaseServerFor = <R extends Rpc.Any, HE, HR, SS = never, SE = never, SR = never>(
  group: RpcGroup.RpcGroup<R>,
  handlerLayer: Layer.Layer<Rpc.ToHandler<R>, HE, HR>,
  defaultServices: Layer.Layer<SS, SE, SR> = Layer.empty as unknown as Layer.Layer<SS, SE, SR>,
) => {
  const makeClient = () => RpcTest.makeClient(group)
  type Client = RpcClient.RpcClient<R>

  const serverLayer = (options: BaseServerOptions<Layer.Layer<SS, SE, SR>> = {}) => {
    const { services = defaultServices, ...base } = options
    return handlerLayer.pipe(Layer.provideMerge(services), Layer.provideMerge(layerTestInfra(base)))
  }

  type ServerLayer = ReturnType<typeof serverLayer>
  type ServerServices = Layer.Success<ServerLayer>

  const withServer = <A, E>(
    use: (client: Client) => Effect.Effect<A, E, ServerServices | Scope.Scope>,
    ...args: [Layer.Services<ServerLayer>] extends [never]
      ? [options?: BaseServerOptions<Layer.Layer<SS, SE, SR>>]
      : [missing: Layer.Services<ServerLayer>]
  ) =>
    Effect.runPromise(
      makeClient().pipe(
        Effect.flatMap(use),
        Effect.provide(
          serverLayer(
            args[0] as BaseServerOptions<Layer.Layer<SS, SE, SR>> | undefined,
          ) as Layer.Layer<ServerServices, HE | SE, never>,
        ),
        Effect.scoped,
      ),
    )

  return { makeClient, serverLayer, withServer }
}

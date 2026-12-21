import type { SkillInstall } from "@ivin/contracts/server"
import { Effect, Layer } from "effect"
import type { Rpc, RpcGroup } from "effect/rpc"
import { execFile } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { inject } from "vitest"
// Declares the `cliPath` that `inject` reads: the augmentation sits in the global setup.
import type {} from "../../../../tools/test-setup/cli-global-setup.ts"
import { layerKeybindingsFileOf } from "../modules/keybinding/usecases/keybindings-file.ts"
import { layerChildPluginHost } from "../modules/plugin/adapters/child-plugin-host.ts"
import { layerFsUserPlugins } from "../modules/plugin/adapters/fs-user-plugins.ts"
import { runPluginHost } from "../modules/plugin/usecases/run-plugin-host.ts"
import { ProjectIconFolder } from "../modules/project/usecases/project-icon-files.ts"
import { WorkingFolderRoot } from "../modules/project/usecases/working-folder-root.ts"
import { layerFsSettingsFile } from "../modules/setting/adapters/fs-settings-file.ts"
import { layerSettingsFileOf } from "../modules/setting/usecases/settings-file.ts"
import { SkillInstallation } from "../modules/skill/usecases/skill-installation.ts"
import { FileFolder } from "../modules/transcript/usecases/file-folder.ts"
import { ImageFolder } from "../modules/transcript/usecases/image-folder.ts"
import { layerDatabase } from "../shared/adapters/database.ts"
import { serveGroupOverSocket } from "./serve-group.ts"
import { testServerInfo } from "./test-server-info.ts"

export interface CliRun {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

// The CLI is built once for the run, by the `cli-global-setup` project setup.
export const runCli = (args: readonly string[], env: Record<string, string> = {}) =>
  new Promise<CliRun>((resolve) => {
    execFile(
      process.execPath,
      [inject("cliPath"), ...args],
      { env: { ...process.env, ...env } },
      (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code ?? 1) : 0, stdout, stderr }),
    )
  })

// Unix socket paths stop at about 104 bytes on macOS.
export const tempSocketPath = () => join(mkdtempSync(join(tmpdir(), "ivin-")), "s.sock")

export interface CliServerOptions {
  readonly settings?: string | null
  // A real folder for settings.json, watched as the app does, and for plugins; `settings` is then ignored.
  readonly ivinHome?: string
  readonly keybindings?: string | null
  readonly version?: string
  readonly skills?: ReadonlyArray<SkillInstall>
  // Runs the plugin host from this entry, so the plugins of `ivinHome` run their server halves.
  readonly pluginHostEntry?: string
}

const layerCliBase = ({
  settings = null,
  keybindings = null,
  ivinHome,
  skills = [],
  pluginHostEntry,
}: CliServerOptions) =>
  Layer.mergeAll(
    layerDatabase(":memory:"),
    Layer.succeed(ImageFolder)({ path: mkdtempSync(join(tmpdir(), "ivin-images-")) }),
    Layer.succeed(FileFolder)({ path: mkdtempSync(join(tmpdir(), "ivin-files-")) }),
    Layer.succeed(ProjectIconFolder)({
      path: mkdtempSync(join(tmpdir(), "ivin-project-icons-")),
    }),
    Layer.succeed(WorkingFolderRoot)({ path: mkdtempSync(join(tmpdir(), "ivin-worktrees-")) }),
    ivinHome === undefined ? layerSettingsFileOf([settings]) : layerFsSettingsFile(ivinHome),
    layerKeybindingsFileOf([keybindings]),
    Layer.succeed(SkillInstallation)(Effect.succeed(skills)),
    ivinHome === undefined ? Layer.empty : layerFsUserPlugins(ivinHome),
    pluginHostEntry === undefined
      ? Layer.empty
      : layerChildPluginHost(process.execPath, pluginHostEntry),
  )

// Runs `use` while a socket server mounting only `group` and `services` answers on `socketPath`.
export const cliServerFor = <R extends Rpc.Any, HE, HR, SS = never, SE = never, SR = never>(
  group: RpcGroup.RpcGroup<R>,
  handlerLayer: Layer.Layer<Rpc.ToHandler<R>, HE, HR>,
  services: Layer.Layer<SS, SE, SR> = Layer.empty as unknown as Layer.Layer<SS, SE, SR>,
) => {
  const layerServer = (options: CliServerOptions) =>
    services.pipe(Layer.provideMerge(layerCliBase(options)))
  type Services = Layer.Success<ReturnType<typeof layerServer>>
  type RunOnServer = <A, E>(effect: Effect.Effect<A, E, Services>) => Promise<A>

  const withCliServer = <A>(
    use: (socketPath: string, run: RunOnServer) => Promise<A>,
    { version = "1.2.3", ...options }: CliServerOptions = {},
  ) => {
    const socketPath = tempSocketPath()
    return Effect.gen(function* () {
      if (options.pluginHostEntry !== undefined) {
        yield* Effect.forkScoped(runPluginHost() as Effect.Effect<void, never, Services>)
      }
      yield* serveGroupOverSocket(
        group,
        handlerLayer as Layer.Layer<Rpc.ToHandler<R>, HE, Services>,
        socketPath,
        { ...testServerInfo, version },
      ) as Effect.Effect<void, never, Services>
      const ctx = yield* Effect.context<Services>()
      const run: RunOnServer = (effect) => Effect.runPromise(Effect.provide(effect, ctx))
      return yield* Effect.promise(() => use(socketPath, run))
    }).pipe(
      Effect.provide(layerServer(options) as Layer.Layer<Services, SE, never>),
      Effect.scoped,
      Effect.runPromise,
    )
  }

  return { withCliServer }
}

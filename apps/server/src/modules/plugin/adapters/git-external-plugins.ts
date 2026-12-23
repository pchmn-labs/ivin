import { Effect, Layer } from "effect"
import { execFile } from "node:child_process"
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { join, sep } from "node:path"
import { LoginShellPath } from "../../../shared/usecases/login-shell-path.ts"
import { readSource } from "../rules/external-plugin.ts"
import {
  ExternalPlugins,
  type FetchedPlugin,
  PluginNotFetched,
} from "../usecases/external-plugins.ts"
import { foldersIn } from "./fs-user-plugins.ts"
import { pluginFolderChanges } from "./plugin-folder-changes.ts"

const GIT_TIME_LIMIT_MS = 5 * 60_000

const readText = (path: string) => readFile(path, "utf8").catch(() => null)
const isFolder = (path: string) =>
  stat(path).then(
    (s) => s.isDirectory(),
    () => false,
  )

class GitFailed extends Error {}
class FolderMissing extends Error {}

const git = (args: readonly string[], env: NodeJS.ProcessEnv) =>
  new Promise<string>((resolve, reject) => {
    execFile(
      "git",
      [...args],
      { env, timeout: GIT_TIME_LIMIT_MS, maxBuffer: 16 << 20 },
      (error, stdout, stderr) => {
        if (error === null) return resolve(stdout.trim())
        const said = stderr
          .split("\n")
          .filter((line) => line.trim() !== "" && !line.startsWith("warning:"))
          .join("\n")
          .trim()
        reject(new GitFailed(error.killed ? "git did not finish in time" : said || error.message))
      },
    )
  })

// SSH must fail rather than ask for a passphrase or a host key; the user's own ssh command is kept.
const promptlessEnv = async (): Promise<NodeJS.ProcessEnv> => {
  // An empty GIT_ASKPASS also turns off core.askPass and SSH_ASKPASS; credential helpers still answer.
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "" }
  if (env["GIT_SSH_COMMAND"] !== undefined || env["GIT_SSH"] !== undefined) return env
  const configured = await git(["config", "--get", "core.sshCommand"], env).catch(() => "")
  return { ...env, GIT_SSH_COMMAND: `${configured || "ssh"} -o BatchMode=yes` }
}

// A fetch the server stopped while it ran leaves its folder; fetches run one at a time, so any found is stale.
const removeStaleFetches = async (root: string) => {
  for (const name of await readdir(root).catch(() => [])) {
    if (name.startsWith(".fetch-")) await rm(join(root, name), { recursive: true, force: true })
  }
}

const sourceFile = (root: string, folderName: string) => join(root, `${folderName}.source.json`)

export const layerGitExternalPlugins = (ivinHome: string) => {
  const root = join(ivinHome, "external-plugins")
  // What `place` and `discard` need besides the fetched folder.
  const stagingOf = new WeakMap<FetchedPlugin, string>()
  return Layer.succeed(ExternalPlugins)({
    root,
    folders: Effect.promise(() => foldersIn(root)),
    changes: pluginFolderChanges(root),
    source: (folderName) =>
      Effect.promise(async () => readSource(await readText(sourceFile(root, folderName)))),
    fetch: ({ url, path, ref }) =>
      Effect.gen(function* () {
        // git is found on the login shell's PATH, which an app opened from the Dock lacks.
        yield* (yield* LoginShellPath).ready
        return yield* Effect.tryPromise({
          try: async () => {
            await mkdir(root, { recursive: true, mode: 0o700 })
            await removeStaleFetches(root)
            const staging = await mkdtemp(join(root, ".fetch-"))
            try {
              const clone = join(staging, "repository")
              const env = await promptlessEnv()
              const inClone = (args: readonly string[]) => git(["-C", clone, ...args], env)
              await git(["init", "--quiet", clone], env)
              await inClone(["remote", "add", "origin", "--", url])
              // A fetch takes a branch, a tag or a commit id alike, where `clone --branch` refuses a commit.
              await inClone([
                "fetch",
                "--quiet",
                "--depth=1",
                "--no-tags",
                "--filter=blob:none",
                "--end-of-options",
                "origin",
                ref ?? "HEAD",
              ])
              if (path !== null)
                await inClone(["sparse-checkout", "set", "--skip-checks", "--", path])
              await inClone([
                "-c",
                "advice.detachedHead=false",
                "checkout",
                "--quiet",
                "FETCH_HEAD",
              ])
              const commit = await inClone(["rev-parse", "FETCH_HEAD^{commit}"])
              const folder = path === null ? clone : join(clone, path)
              const at = ref === null ? "" : ` at ${ref}`
              if (!(await isFolder(folder))) {
                throw new FolderMissing(`The repository has no folder ${path}${at}.`)
              }
              const inside = (await realpath(folder)).startsWith((await realpath(clone)) + sep)
              if (path !== null && !inside) {
                throw new FolderMissing(`${path} leads out of the repository.`)
              }
              if (path === null) await rm(join(clone, ".git"), { recursive: true, force: true })
              const fetched: FetchedPlugin = {
                folder,
                manifest: await readText(join(folder, "package.json")),
                commit,
              }
              stagingOf.set(fetched, staging)
              return fetched
            } catch (error) {
              await rm(staging, { recursive: true, force: true })
              throw error
            }
          },
          catch: (error) =>
            new PluginNotFetched({
              problem: error instanceof FolderMissing ? "noFolder" : "notFetched",
              reason: error instanceof Error ? error.message : String(error),
            }),
        })
      }),
    place: (folderName, fetched, source) =>
      // Interrupted midway, the renames would go on after the permit that orders them is released.
      Effect.uninterruptible(
        Effect.promise(async () => {
          const staging = stagingOf.get(fetched)!
          const target = join(root, folderName)
          const previous = join(staging, "previous")
          await rename(target, previous).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error
          })
          try {
            await rename(fetched.folder, target)
            const partial = join(staging, "source.json")
            await writeFile(partial, `${JSON.stringify(source, null, 2)}\n`)
            await rename(partial, sourceFile(root, folderName))
          } catch (error) {
            await rm(target, { recursive: true, force: true })
            await rename(previous, target).catch(() => {})
            throw error
          } finally {
            await rm(staging, { recursive: true, force: true })
          }
        }),
      ),
    discard: (fetched) =>
      Effect.promise(async () => {
        const staging = stagingOf.get(fetched)
        if (staging !== undefined) await rm(staging, { recursive: true, force: true })
      }),
    remove: (folderName) =>
      Effect.promise(async () => {
        await rm(join(root, folderName), { recursive: true, force: true })
        await rm(sourceFile(root, folderName), { force: true })
      }),
  })
}

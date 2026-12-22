import { Effect } from "effect"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { CommandFailed, type Command, type Input, UsageError } from "./command.ts"
import { Server, socketPathOf, withServer } from "./connection.ts"

const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/

export const appNameError = (name: string) =>
  slug.test(name)
    ? null
    : `"${name}" is not a folder-safe name: use lowercase letters, digits and single dashes, like my-app.`

// The checkout or worktree that holds `cwd`, or `cwd` outside a git repository.
export const checkoutOf = (cwd: string) => {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return cwd
  }
}

// A worktree ivin knows of no session in is still the agent's own checkout.
const inLinkedWorktree = (cwd: string) => {
  try {
    const [gitDir, commonDir] = execFileSync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"],
      { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    )
      .trim()
      .split("\n")
    return gitDir !== commonDir
  } catch {
    return false
  }
}

export const ivinHomeOf = (env: NodeJS.ProcessEnv) => env["IVIN_HOME"] ?? join(homedir(), ".ivin")

// Throws when the folder exists, so that a mini-app is never overwritten.
const writeMiniApp = async (folder: string, name: string, bare: boolean) => {
  if (existsSync(folder)) throw new Error(`${folder} already exists.`)
  // Loaded only here: the template is most of the CLI's bundle, which every other command would parse.
  const { templateFiles } = await import("./app-template.ts")
  for (const { path, content } of templateFiles(bare)) {
    const target = join(folder, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content.replaceAll("__NAME__", name))
  }
}

// `projectApps` is where ivin keeps the project's mini-apps for `cwd`, null when ivin does not know.
export const createMiniApp = async (
  name: string,
  options: { readonly user: boolean; readonly bare: boolean },
  cwd: string,
  env: NodeJS.ProcessEnv,
  projectApps: string | null = null,
) => {
  const root = options.user
    ? join(ivinHomeOf(env), "apps")
    : projectApps !== null && !inLinkedWorktree(cwd)
      ? projectApps
      : join(checkoutOf(cwd), ".ivin", "apps")
  const folder = join(root, name)
  await writeMiniApp(folder, name, options.bare)
  return folder
}

// Asks the running ivin, which knows a workspace project's folder; without it, the git checkout is used.
const projectAppsOf = (cwd: string, env: NodeJS.ProcessEnv) => {
  const socketPath = socketPathOf(env)
  if (socketPath === null) return Effect.succeed(null)
  return withServer(
    socketPath,
    Effect.flatMap(Server, ({ client }) => client["miniApp.appsFolder"]({ folder: cwd })),
    5,
  ).pipe(Effect.orElseSucceed(() => null))
}

const nameOf = (input: Input) => {
  const name = input.positionals[0]?.trim() ?? ""
  if (name === "") return new UsageError({ message: "ivin app create needs a name." })
  const error = appNameError(name)
  return error === null ? name : new UsageError({ message: error })
}

export const appCreate: Command = {
  name: "app create",
  summary: "Create a mini-app from the template",
  usage: "ivin app create <name> [--user] [--bare]",
  description:
    "Writes a mini-app into .ivin/apps/<name>/ of the current project (the session's checkout or worktree; next to the .code-workspace file for a workspace project's session outside a worktree; the git checkout or the current folder when ivin does not know the folder), or into ~/.ivin/apps/<name>/ with --user. It is a React page with a Hono backend in one Node process, drawn with @ivin/kit (ivin's components and CSS tokens), and a lockfile; its README says how to change it. With --bare, the page has neither the kit nor ivin's stylesheet, for a style of its own. Nothing runs: open it from ivin, or run `ivin app start <name>`.",
  options: {
    user: { type: "boolean", description: "Create it in ~/.ivin/apps instead of the project" },
    bare: {
      type: "boolean",
      description: "Leave out @ivin/kit and ivin's stylesheet, for a style of its own",
    },
  },
  maxArguments: 1,
  local: true,
  check: (input) => {
    const name = nameOf(input)
    return name instanceof UsageError ? name : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const name = nameOf(input)
      if (name instanceof UsageError) return yield* name
      const user = input.values["user"] === true
      const projectApps = user ? null : yield* projectAppsOf(process.cwd(), input.env)
      const folder = yield* Effect.tryPromise({
        try: () =>
          createMiniApp(
            name,
            { user, bare: input.values["bare"] === true },
            process.cwd(),
            input.env,
            projectApps,
          ),
        catch: (error) =>
          new CommandFailed({
            reason: "notCreated",
            message: `Could not create mini-app ${name}: ${error instanceof Error ? error.message : String(error)}`,
          }),
      })
      return {
        ok: true,
        text: `Created mini-app ${name} in ${folder}.`,
        json: { name, path: folder },
      }
    }),
}

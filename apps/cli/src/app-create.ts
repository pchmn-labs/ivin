import { Effect } from "effect"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { templateFiles } from "./app-template.ts"
import { CommandFailed, type Command, type Input, UsageError } from "./command.ts"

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

export const ivinHomeOf = (env: NodeJS.ProcessEnv) => env["IVIN_HOME"] ?? join(homedir(), ".ivin")

// Throws when the folder exists, so that a mini-app is never overwritten.
const writeMiniApp = (folder: string, name: string, bare: boolean) => {
  if (existsSync(folder)) throw new Error(`${folder} already exists.`)
  for (const { path, content } of templateFiles(bare)) {
    const target = join(folder, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content.replaceAll("__NAME__", name))
  }
}

export const createMiniApp = (
  name: string,
  options: { readonly user: boolean; readonly bare: boolean },
  cwd: string,
  env: NodeJS.ProcessEnv,
) => {
  const root = options.user ? ivinHomeOf(env) : join(checkoutOf(cwd), ".ivin")
  const folder = join(root, "apps", name)
  writeMiniApp(folder, name, options.bare)
  return folder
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
    "Writes a mini-app into .ivin/apps/<name>/ of the current project (its git checkout, or the current folder outside one), or into ~/.ivin/apps/<name>/ with --user. It is a React page with a Hono backend in one Node process, drawn with @ivin/kit (ivin's components and CSS tokens), and a lockfile; its README says how to change it. With --bare, the page has neither the kit nor ivin's stylesheet, for a style of its own. Nothing runs: open it from ivin, or run `ivin app start <name>`.",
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
      const folder = yield* Effect.try({
        try: () =>
          createMiniApp(
            name,
            { user: input.values["user"] === true, bare: input.values["bare"] === true },
            process.cwd(),
            input.env,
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

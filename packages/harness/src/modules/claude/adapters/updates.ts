import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import type { ProgramUpdates } from "../../../shared/harness-provider.ts"
import { fetchVersion, readInstalledVersion, runUpdate } from "../../../shared/program-version.ts"
import { claudeConfigFolder } from "../rules/config-folder.ts"
import { releaseChannel } from "../rules/release-channel.ts"

const DIST_TAGS = "https://registry.npmjs.org/-/package/@anthropic-ai/claude-code/dist-tags"

const readSettings = (env: NodeJS.ProcessEnv) =>
  Effect.promise(() =>
    readFile(join(claudeConfigFolder(env, homedir()), "settings.json"), "utf8").catch(() => null),
  )

export const claudeUpdates = (env: Effect.Effect<NodeJS.ProcessEnv>): ProgramUpdates => ({
  installedVersion: Effect.flatMap(env, (env) => readInstalledVersion("claude", env)),
  latestVersion: () =>
    env.pipe(
      Effect.flatMap(readSettings),
      Effect.flatMap((settings) => fetchVersion(DIST_TAGS, releaseChannel(settings))),
    ),
  update: Effect.flatMap(env, (env) => runUpdate("claude", ["update"], env)),
})

import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"

// The OpenCode TUI's own state, not a documented config: any failure to read it reads as none.
export const readTuiState = (env: NodeJS.ProcessEnv): Effect.Effect<string | null> =>
  Effect.promise(() =>
    readFile(
      join(env["XDG_STATE_HOME"] || join(homedir(), ".local", "state"), "opencode", "model.json"),
      "utf8",
    ).catch(() => null),
  )

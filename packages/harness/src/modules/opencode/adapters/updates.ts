import type { ProgramUpdates } from "../../../shared/harness-provider.ts"
import { fetchVersion, readInstalledVersion, runUpdate } from "../../../shared/program-version.ts"

// OpenCode 1 and 2 are two npm packages, and only 2 is on OpenCode's own update service.
const LATEST_1 = "https://registry.npmjs.org/opencode-ai/latest"
const LATEST = "https://opencode.ai/update/api/latest/cli/npm"

export const openCodeUpdates: ProgramUpdates = {
  installedVersion: readInstalledVersion("opencode"),
  latestVersion: (installed) => fetchVersion(installed.startsWith("1.") ? LATEST_1 : LATEST),
  update: runUpdate("opencode", ["upgrade"]),
}

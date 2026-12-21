import type { ProgramUpdates } from "../../../shared/harness-provider.ts"
import { fetchVersion, readInstalledVersion, runUpdate } from "../../../shared/program-version.ts"

// The manifests Antigravity's install.sh reads, one per platform.
const MANIFESTS = "https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests"
const ARCH = process.arch === "x64" ? "amd64" : process.arch

export const agyUpdates: ProgramUpdates = {
  installedVersion: readInstalledVersion("agy"),
  latestVersion: () => fetchVersion(`${MANIFESTS}/${process.platform}_${ARCH}.json`),
  update: runUpdate("agy", ["update"]),
}

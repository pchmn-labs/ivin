import { CliRpcs } from "@ivin/contracts/cli"
import { getShellInstall } from "../../modules/cli/usecases/get-shell-install.ts"
import { installInShell } from "../../modules/cli/usecases/install-in-shell.ts"
import { logFailures } from "./log-failures.ts"

export const cliHandlers = CliRpcs.toLayer(
  logFailures(
    CliRpcs.of({
      "cli.getShellInstall": () => getShellInstall,
      "cli.installInShell": () => installInShell,
    }),
  ),
)

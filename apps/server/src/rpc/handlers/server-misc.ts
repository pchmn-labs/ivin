import { CliRpcs } from "@ivin/contracts/cli"
import { LogRpcs } from "@ivin/contracts/log"
import { OnboardingRpcs } from "@ivin/contracts/onboarding"
import { ServerRpcs } from "@ivin/contracts/server"
import { getShellInstall } from "../../modules/cli/usecases/get-shell-install.ts"
import { installInShell } from "../../modules/cli/usecases/install-in-shell.ts"
import { writeError } from "../../modules/log/usecases/write-error.ts"
import { finishOnboarding } from "../../modules/onboarding/usecases/finish-onboarding.ts"
import { getOnboarding } from "../../modules/onboarding/usecases/get-onboarding.ts"
import { doctor } from "../../modules/server/usecases/doctor.ts"
import { getHomeFolder } from "../../modules/server/usecases/get-home-folder.ts"
import { getRunOptions } from "../../modules/server/usecases/get-run-options.ts"
import { getVersion } from "../../modules/server/usecases/get-version.ts"
import { listHarnesses } from "../../modules/server/usecases/list-harnesses.ts"

export const serverMiscHandlers = {
  ...ServerRpcs.of({
    "server.getVersion": () => getVersion,
    "server.listHarnesses": () => listHarnesses,
    "server.getRunOptions": ({ harness }) => getRunOptions(harness),
    "server.getHomeFolder": () => getHomeFolder,
    "server.doctor": () => doctor,
  }),
  ...OnboardingRpcs.of({
    "onboarding.get": () => getOnboarding,
    "onboarding.finish": () => finishOnboarding,
  }),
  ...CliRpcs.of({
    "cli.getShellInstall": () => getShellInstall,
    "cli.installInShell": () => installInShell,
  }),
  ...LogRpcs.of({
    "log.writeError": (report) => writeError(report),
  }),
}

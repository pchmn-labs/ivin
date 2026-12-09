import type { HarnessCheck } from "@ivin/contracts/server"
import type { SetupCheckProps } from "@ivin/plugin-api/ui"

export const agentCheck = ({
  program,
}: HarnessCheck): Pick<SetupCheckProps, "state" | "detail" | "fix"> => {
  if (program === null) return { state: "ready", detail: "Nothing to install" }
  return program.path === null
    ? { state: "missing", detail: "Not found on your PATH", fix: program.install }
    : { state: "ready", detail: program.path }
}

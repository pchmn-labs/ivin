export type ProcessExit =
  | { readonly error: { readonly message: string; readonly code?: string } }
  | { readonly code: number | null; readonly signal: string | null }

export const describeExit = (
  agentName: string,
  exit: ProcessExit,
  stderr: string,
  options: { readonly stoppedByIvin?: boolean } = {},
): string => {
  if ("error" in exit) {
    return exit.error.code === "ENOENT"
      ? `${agentName} is not installed, or it is not on the PATH.`
      : `Could not start ${agentName}: ${exit.error.message}`
  }
  if (options.stoppedByIvin) return `${agentName} was stopped.`
  const what = `${agentName} stopped unexpectedly (${exit.signal ?? `exit code ${exit.code}`}).`
  return stderr === "" ? what : `${what} ${stderr}`
}

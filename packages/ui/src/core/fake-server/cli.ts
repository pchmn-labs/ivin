import { Effect } from "effect"
import {
  CliRpcs,
  type ShellCommandNotOurs,
  type ShellFoldersRefused,
  type ShellInstall,
} from "@ivin/contracts/cli"

export interface FakeShell {
  // What `cli.getShellInstall` returns.
  installed: ShellInstall | null
  // What the next `cli.installInShell` does: install there, or fail with this error.
  nextInstall: ShellInstall | ShellFoldersRefused | ShellCommandNotOurs
}

export const fakeCliSlice = () => {
  const shell: FakeShell = {
    installed: null,
    nextInstall: { folder: "/usr/local/bin", path: "/usr/local/bin/ivin", onPath: true },
  }
  const handlers = CliRpcs.of({
    "cli.getShellInstall": () => Effect.sync(() => shell.installed),
    "cli.installInShell": () =>
      Effect.suspend(() => {
        const next = shell.nextInstall
        if ("_tag" in next) return Effect.fail(next)
        shell.installed = next
        return Effect.succeed(next)
      }),
  })
  return { group: CliRpcs, handlers, controls: { shell } }
}

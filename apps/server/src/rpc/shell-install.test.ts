import { CliRpcs, type FolderRefusal } from "@ivin/contracts/cli"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import type { ShellFolder } from "../modules/cli/rules/shell-install-plan.ts"
import { layerShellCommandOf } from "../modules/cli/usecases/shell-command.ts"
import { cliHandlers } from "./handlers/cli.ts"
import { type ClientOf, testBaseServerFor } from "./test-server-base.ts"

const command = "/Users/me/Library/Application Support/ivin/bin/ivin"
const system = "/usr/local/bin"
const local = "/Users/me/.local/bin"

const { makeClient, serverLayer } = testBaseServerFor(CliRpcs, cliHandlers)
type Client = ClientOf<typeof CliRpcs>

const withShell = <A, E>(
  shell: {
    folders: ReadonlyArray<ShellFolder>
    shellPath?: ReadonlyArray<string> | null
    linkRefusal?: FolderRefusal
  },
  use: (client: Client) => Effect.Effect<A, E>,
) =>
  makeClient().pipe(
    Effect.flatMap(use),
    Effect.provide(
      serverLayer().pipe(
        Layer.provide(layerShellCommandOf({ command, shellPath: ["/usr/bin", system], ...shell })),
      ),
    ),
    Effect.scoped,
    Effect.runPromise,
  )

const empty = (path: string, refusal: FolderRefusal | null = null): ShellFolder => ({
  path,
  refusal,
  entry: { kind: "absent" },
})

test("cli.installInShell links ivin into /usr/local/bin, and cli.getShellInstall then reports it", async () => {
  const result = await withShell({ folders: [empty(system), empty(local)] }, (client) =>
    Effect.gen(function* () {
      const before = yield* client["cli.getShellInstall"]()
      const installed = yield* client["cli.installInShell"]()
      return { before, installed, after: yield* client["cli.getShellInstall"]() }
    }),
  )

  const install = { folder: system, path: "/usr/local/bin/ivin", onPath: true }
  expect(result).toEqual({ before: null, installed: install, after: install })
})

test("with no folder writable, the install fails naming each folder and its reason", async () => {
  const error = await withShell(
    { folders: [empty(system, "permissionDenied"), empty(local, "readOnly")] },
    (client) => Effect.flip(client["cli.installInShell"]()),
  )

  expect(error).toMatchObject({
    _tag: "ShellFoldersRefused",
    folders: [
      { path: system, reason: "permissionDenied" },
      { path: local, reason: "readOnly" },
    ],
  })
})

test("a link that fails in a folder that looked writable names that folder", async () => {
  const error = await withShell(
    { folders: [empty(system), empty(local)], linkRefusal: "unknown" },
    (client) => Effect.flip(client["cli.installInShell"]()),
  )

  expect(error).toMatchObject({ folders: [{ path: system, reason: "unknown" }] })
})

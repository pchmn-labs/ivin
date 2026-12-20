import { FileRpcs } from "@ivin/contracts/file"
import { SessionRpcs } from "@ivin/contracts/session"
import { Effect, Layer } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { git } from "./git-fixture.ts"
import { fileHandlers, layerFileServices } from "./handlers/file.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { type ClientOf, testServerFor } from "./test-server.ts"

const FileRepoRpcs = SessionRpcs.merge(FileRpcs)
export type FileRepoClient = ClientOf<typeof FileRepoRpcs>

export const { withServer: withFileServer } = testServerFor(
  FileRepoRpcs,
  Layer.mergeAll(sessionHandlers, fileHandlers),
  layerFileServices,
)

export const write = (path: string, text = "") => {
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, text)
}

export const commitAll = (repo: string) => {
  git(repo, "add", "--all")
  git(repo, "commit", "--quiet", "-m", "commit")
}

export const callIn = <A>(
  projectPath: string,
  call: (client: FileRepoClient, sessionId: string) => Effect.Effect<A, { readonly _tag: string }>,
) =>
  withFileServer((client) =>
    Effect.gen(function* () {
      const { id } = yield* client["session.create"]({ projectPath })
      return yield* call(client, id).pipe(Effect.catch((error) => Effect.succeed(error._tag)))
    }),
  )

export const changesIn = (projectPath: string) =>
  callIn(projectPath, (client, sessionId) => client["file.listChanges"]({ sessionId }))

export const committedChangesIn = (projectPath: string) =>
  callIn(projectPath, (client, sessionId) => client["file.listCommittedChanges"]({ sessionId }))

export const committedDiffIn = (projectPath: string, path: string) =>
  callIn(projectPath, (client, sessionId) => client["file.readCommittedDiff"]({ sessionId, path }))

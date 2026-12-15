import type { Json, Session } from "@ivin/plugin-api/server"
import { GhError, issuesDisabled, referencesFailure, type GhFailure } from "../rules/gh-failure.ts"
import { sessionIdArg } from "../rules/command-args.ts"
import { isRecord } from "../rules/is-record.ts"
import {
  byRecentUpdate,
  cutStates,
  readReferences,
  REFERENCE_LISTS,
  REFERENCES_LIMIT,
  referenceFields,
  referenceJson,
  type Reference,
  type ReferenceKind,
} from "../rules/references.ts"
import { gh, repoOf } from "./gh.ts"
import { fresh, type GithubState } from "./state.ts"

export const REFERENCES_FOR = 2 * 60_000

type FolderRepository =
  | { readonly session: Session; readonly repo: string }
  | { readonly name: string; readonly failure: GhFailure }

export const readReferenceList = async (
  github: GithubState,
  session: Session,
  repo: string,
  kind: ReferenceKind,
  state: "open" | "closed",
): Promise<ReadonlyArray<Reference>> => {
  const key = `${repo}:${kind}:${state}`
  const hit = fresh(github.references, key, REFERENCES_FOR)
  if (hit !== undefined) return hit
  const args = [kind === "pr" ? "pr" : "issue", "list", "--repo", repo, "--state", state]
  let value: ReadonlyArray<Reference>
  try {
    const output = await gh(
      github,
      [...args, "--limit", String(REFERENCES_LIMIT), "--json", referenceFields(kind)],
      session,
    )
    value = readReferences(output, kind)
  } catch (error) {
    if (!(error instanceof GhError && kind === "issue" && issuesDisabled(error.failure)))
      throw error
    value = []
  }
  github.references.set(key, { value, at: Date.now() })
  return value
}

// No `repositoryFolders`: gh runs in the working folder.
const referencesSessions = async (
  github: GithubState,
  args: Json,
): Promise<ReadonlyArray<Session>> => {
  const sessionId = sessionIdArg(args)
  const session = sessionId === null ? undefined : await github.ctx.sessions.get(sessionId)
  if (session === undefined) throw new Error("A session id is required.")
  const folders = isRecord(args) ? args.repositoryFolders : undefined
  if (!Array.isArray(folders) || folders.length === 0) return [session]
  return folders
    .filter((folder): folder is string => typeof folder === "string" && folder.startsWith("/"))
    .map((folder) => ({ ...session, workingFolder: folder }))
}

// Two folders can share a remote; a failed `gh repo view` is named after its folder.
export const repositoriesOf = async (github: GithubState, args: Json) => {
  const read = await Promise.all(
    (await referencesSessions(github, args)).map(
      async (session): Promise<FolderRepository | null> => {
        try {
          const repo = await repoOf(github, session, { retry: true })
          return repo === null ? null : { session, repo: repo.nameWithOwner }
        } catch (error) {
          if (!(error instanceof GhError)) throw error
          const folder = session.workingFolder
          return { name: folder.slice(folder.lastIndexOf("/") + 1), failure: error.failure }
        }
      },
    ),
  )
  const seen = new Set<string>()
  return read.filter((entry): entry is FolderRepository => {
    if (entry === null) return false
    if (!("repo" in entry)) return true
    if (seen.has(entry.repo)) return false
    seen.add(entry.repo)
    return true
  })
}

// The repositories' latest issues and pull requests in every state, for the composer's `#`.
export const listReferences = async (github: GithubState, args: Json) => {
  const repositories = await repositoriesOf(github, args)
  const read = await Promise.all(
    repositories.map(async (entry) => {
      if (!("repo" in entry)) return { name: entry.name, error: referencesFailure(entry.failure) }
      try {
        const lists = await Promise.all(
          REFERENCE_LISTS.map(async ({ kind, state }) => {
            const items = await readReferenceList(github, entry.session, entry.repo, kind, state)
            return { kind, state, items, count: items.length }
          }),
        )
        return {
          name: entry.repo,
          items: byRecentUpdate(lists.flatMap((list) => list.items)).map(referenceJson),
          cut: [...cutStates(lists)],
        }
      } catch (error) {
        if (!(error instanceof GhError)) throw error
        return { name: entry.repo, error: referencesFailure(error.failure) }
      }
    }),
  )
  return { repositories: read }
}

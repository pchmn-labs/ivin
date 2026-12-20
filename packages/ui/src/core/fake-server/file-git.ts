import { Effect, PubSub } from "effect"
import {
  GitFailed,
  type CommittedChangeList,
  type ChangeList,
  type FileDiff,
} from "@ivin/contracts/file"
import { SessionNotFound } from "@ivin/contracts/session"
import type { FakeState, RpcHandlers } from "./state.ts"

export const fileGitHandlers = (state: FakeState) => {
  const { sessions } = state
  const {
    gitStatus,
    changes,
    diffs,
    committedChanges,
    baseBranches,
    committedDiffs,
    discardFailures,
    diskChanges,
    rootOf,
  } = state.file
  return {
    "file.gitStatus": ({ sessionId, folder }: { sessionId: string; folder?: string }) =>
      Effect.suspend(() => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(gitStatus.get(rootOf(session, folder)) ?? [])
      }),
    "file.listChanges": ({ sessionId }: { sessionId: string }) =>
      Effect.suspend((): Effect.Effect<ChangeList, SessionNotFound | GitFailed> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const listed = changes.get(session.workingFolder) ?? { kind: "listed", changes: [] }
        return "gitMessage" in listed
          ? Effect.fail(new GitFailed({ sessionId, gitMessage: listed.gitMessage }))
          : Effect.succeed(listed)
      }),
    "file.readDiff": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend((): Effect.Effect<FileDiff, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(
          diffs.get(`${session.workingFolder}/${path}`) ?? { kind: "unchanged" },
        )
      }),
    "file.listCommittedChanges": ({
      sessionId,
      base,
      bases,
    }: {
      sessionId: string
      base?: string
      bases?: Readonly<Record<string, string>>
    }) =>
      Effect.suspend((): Effect.Effect<CommittedChangeList, SessionNotFound | GitFailed> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const asked =
          bases === undefined
            ? base
            : Object.entries(bases)
                .map(([name, picked]) => `${name}=${picked}`)
                .join(",")
        const listed = committedChanges.get(`${session.workingFolder}\n${asked}`) ??
          committedChanges.get(session.workingFolder) ?? {
            kind: "listed",
            base: "origin/main",
            changes: [],
          }
        if ("gitMessage" in listed)
          return Effect.fail(new GitFailed({ sessionId, gitMessage: listed.gitMessage }))
        return Effect.succeed(
          listed.kind === "listed"
            ? { ...listed, automatic: listed.automatic ?? { base: listed.base } }
            : listed,
        )
      }),
    "file.listBaseBranches": () => Effect.sync(() => ({ ...baseBranches })),
    "file.readCommittedDiff": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend((): Effect.Effect<FileDiff, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(
          committedDiffs.get(`${session.workingFolder}/${path}`) ?? { kind: "unchanged" },
        )
      }),
    "file.discardChanges": ({
      sessionId,
      paths,
    }: {
      sessionId: string
      paths: ReadonlyArray<string>
    }) =>
      Effect.suspend((): Effect.Effect<void, SessionNotFound | GitFailed> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const { workingFolder } = session
        const gitMessage = paths
          .map((path) => discardFailures.get(`${workingFolder}/${path}`))
          .find((message) => message !== undefined)
        if (gitMessage !== undefined) return Effect.fail(new GitFailed({ sessionId, gitMessage }))
        const listed = changes.get(workingFolder)
        if (listed !== undefined && "changes" in listed)
          changes.set(workingFolder, {
            kind: "listed",
            changes: listed.changes.filter((change) => !paths.includes(change.path)),
          })
        return PubSub.publish(diskChanges, { workingFolder, change: { paths } }).pipe(Effect.asVoid)
      }),
  } satisfies Partial<RpcHandlers>
}

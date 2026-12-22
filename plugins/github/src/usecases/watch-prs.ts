import type { Session } from "@ivin/plugin-api/server"
import { readPrData } from "../rules/annotation-data.ts"
import { issuesNamedIn } from "../rules/body-issues.ts"
import { classifyGhFailure, failureMessage, GhError } from "../rules/gh-failure.ts"
import { githubIssueUrl } from "../rules/github-url.ts"
import { relationHeld, roleHeld, type Holder } from "../rules/session-annotations.ts"
import { PR_BATCH, prBatchQuery, readPrBatch } from "../rules/pr-batch.ts"
import {
  isFinished,
  POLL_EVERY,
  POLL_TICK,
  pollEveryFor,
  prBodyOf,
  readPrView,
} from "../rules/pr-status.ts"
import { batches } from "../rules/reference-statuses.ts"
import { runGhWithToken } from "./gh.ts"
import { queryToken } from "./project-account.ts"
import { pauseAccount, pauseOf } from "./rate-limit-pause.ts"
import { prHolders, writePr } from "./pr-annotations.ts"
import { readReferenceIn } from "./read-reference.ts"
import { report, type GithubState, type Watch } from "./state.ts"

export const REFRESH_AFTER = 5_000
export const PR_POLL = "github:prs"

const unwatch = ({ watched, prTicker }: GithubState, url: string) => {
  watched.delete(url)
  if (watched.size > 0 || prTicker.stop === null) return
  prTicker.stop()
  prTicker.stop = null
}

const markError = async (
  github: GithubState,
  holders: ReadonlyArray<Holder>,
  url: string,
  error: unknown,
) => {
  const message =
    error instanceof GhError
      ? error.message
      : failureMessage(classifyGhFailure({ rejected: String(error) }))
  for (const holder of holders) {
    await writePr(github, holder.session.id, url, (existing) => ({
      ...(existing ?? { url, relation: relationHeld(holder) }),
      error: message,
    }))
  }
}

// A failed lookup keeps the mentions found before.
const mentionsOf = async (
  github: GithubState,
  session: Session,
  url: string,
  body: string,
  closes: ReadonlyArray<string>,
  before: ReadonlyArray<string>,
): Promise<ReadonlyArray<string>> => {
  const repo = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\//.exec(url)?.[1]
  if (repo === undefined) return []
  const named = issuesNamedIn(body, repo)
  const found = new Set(named.urls)
  try {
    const references = await Promise.all(
      named.numbers.map((number) => readReferenceIn(github, session, repo, number)),
    )
    for (const reference of references) {
      const issue = reference?.kind === "issue" ? githubIssueUrl(reference.url) : null
      if (issue !== null) found.add(issue)
    }
  } catch (error) {
    report("mentions", error)
    return before.filter((issue) => !closes.includes(issue))
  }
  return [...found].filter((issue) => !closes.includes(issue))
}

interface Target {
  readonly url: string
  readonly pr: Watch
  readonly holders: ReadonlyArray<Holder>
}

const writeView = async (github: GithubState, { url, pr, holders }: Target, output: string) => {
  const lastMerge = holders
    .flatMap((holder) => holder.annotations)
    .filter((annotation) => annotation.ns === "github")
    .map((annotation) => readPrData(annotation.data)?.merge)
    .find((merge) => merge !== undefined)
  const view = readPrView(output, lastMerge)
  if (view === null) {
    await markError(github, holders, url, new GhError({ kind: "other", detail: "" }))
    return
  }
  const lastMentions = holders
    .flatMap((holder) => holder.annotations)
    .findLast((annotation) => readPrData(annotation.data)?.mentions !== undefined)
  const mentions = await mentionsOf(
    github,
    holders[0]!.session,
    url,
    prBodyOf(output),
    view.closes ?? [],
    lastMentions === undefined ? [] : (readPrData(lastMentions.data)?.mentions ?? []),
  )
  const fields = { ...view, ...(mentions.length === 0 ? {} : { mentions }) }
  for (const holder of holders) {
    await writePr(github, holder.session.id, url, (existing) => ({
      url,
      relation: existing?.relation ?? relationHeld(holder),
      role: existing?.role ?? roleHeld(holder),
      ...(existing?.fromBranch === true && { fromBranch: true }),
      ...fields,
    }))
  }
  if (isFinished(fields.state)) {
    unwatch(github, url)
    github.finished.add(url)
    return
  }
  pr.dueAt = pr.fetchedAt + pollEveryFor(fields, pr.fetchedAt - (pr.pushedAt ?? -Infinity))
}

// Null, or when the account may read statuses again.
const readBatch = async (
  github: GithubState,
  account: string,
  targets: ReadonlyArray<Target>,
): Promise<number | null> => {
  const query = prBatchQuery(targets.map((target) => target.url))
  let batch
  try {
    if (query === null) throw new GhError({ kind: "other", detail: "not a pull request URL" })
    const result = await runGhWithToken(
      github,
      ["api", "-i", "graphql", "-f", `query=${query}`],
      account,
    )
    batch = readPrBatch(result, targets.length, Date.now())
  } catch (error) {
    for (const target of targets) await markError(github, target.holders, target.url, error)
    return null
  }
  for (const [index, target] of targets.entries()) {
    const view = batch.views[index]!
    if (typeof view === "string") await writeView(github, target, view)
    else await markError(github, target.holders, target.url, new GhError(view))
  }
  return batch.pausedUntil
}

// One query per account and batch of pull requests, since each account has its own points.
const fetchPrs = async (github: GithubState, urls: Iterable<string>) => {
  const claimed = [...new Set(urls)].flatMap((url) => {
    const pr = github.watched.get(url)
    if (pr === undefined || pr.fetching) return []
    pr.fetching = true
    return [{ url, pr }]
  })
  try {
    const now = Date.now()
    const byAccount = new Map<string, Target[]>()
    const tokens = new Map<string, string>()
    for (const { url, pr } of claimed) {
      pr.fetchedAt = now
      pr.dueAt = now + POLL_EVERY
      const holders = await prHolders(github, url)
      if (holders.length === 0) {
        unwatch(github, url)
        continue
      }
      const { projectPath } = holders[0]!.session
      const account = tokens.get(projectPath) ?? (await queryToken(github, projectPath))
      tokens.set(projectPath, account)
      byAccount.set(account, [...(byAccount.get(account) ?? []), { url, pr, holders }])
    }
    await Promise.all(
      [...byAccount].map(async ([account, targets]) => {
        const paused = pauseOf(github, account)
        if (paused !== null) {
          for (const target of targets) target.pr.dueAt = paused
          return
        }
        for (const batch of batches(targets, PR_BATCH)) {
          const until = await readBatch(github, account, batch)
          if (until === null) continue
          pauseAccount(github, account, until)
          for (const target of targets) target.pr.dueAt = Math.max(target.pr.dueAt, until)
          return
        }
      }),
    )
  } finally {
    for (const { pr } of claimed) pr.fetching = false
  }
}

const isFresh = (pr: Watch, now: number) => now - pr.fetchedAt < REFRESH_AFTER

export const refreshPrs = async (github: GithubState, urls: Iterable<string>) => {
  const now = Date.now()
  await fetchPrs(
    github,
    [...urls].filter((url) => {
      const pr = github.watched.get(url)
      return pr !== undefined && !isFresh(pr, now)
    }),
  )
}

export const watchPr = (github: GithubState, url: string, pushedAt?: number) => {
  const pr = github.watched.get(url)
  if (pr !== undefined) {
    if (pushedAt !== undefined) pr.pushedAt = Math.max(pr.pushedAt ?? 0, pushedAt)
    return
  }
  if (github.finished.has(url)) return
  github.watched.set(url, { dueAt: 0, fetchedAt: 0, pushedAt, fetching: false })
  github.prTicker.stop ??= github.ctx.poll(
    PR_POLL,
    async () => {
      const now = Date.now()
      const due = [...github.watched].filter(([, pr]) => now >= pr.dueAt).map(([url]) => url)
      await fetchPrs(github, due).catch((error) => report("pull request poll", error))
    },
    { every: POLL_TICK },
  )
}

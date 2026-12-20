import type { Session } from "@ivin/plugin-api/server"
import { readPrData } from "../rules/annotation-data.ts"
import { issuesNamedIn } from "../rules/body-issues.ts"
import { classifyGhFailure, failureMessage, GhError } from "../rules/gh-failure.ts"
import { githubIssueUrl } from "../rules/github-url.ts"
import { relationHeld, roleHeld, type Holder } from "../rules/session-annotations.ts"
import {
  isFinished,
  POLL_EVERY,
  POLL_TICK,
  pollEveryFor,
  PR_VIEW_FIELDS,
  prBodyOf,
  readPrView,
} from "../rules/pr-status.ts"
import { gh } from "./gh.ts"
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

const readPrStatus = async (github: GithubState, url: string, pr: Watch) => {
  const now = Date.now()
  pr.fetchedAt = now
  pr.dueAt = now + POLL_EVERY
  const holders = await prHolders(github, url)
  if (holders.length === 0) {
    unwatch(github, url)
    return
  }
  let output: string
  try {
    output = await gh(github, ["pr", "view", url, "--json", PR_VIEW_FIELDS], holders[0]!.session, {
      named: true,
    })
  } catch (error) {
    await markError(github, holders, url, error)
    return
  }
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
  pr.dueAt = now + pollEveryFor(fields, now - (pr.pushedAt ?? -Infinity))
}

const fetchPr = async (github: GithubState, url: string, pr: Watch) => {
  if (pr.fetching) return
  pr.fetching = true
  try {
    await readPrStatus(github, url, pr)
  } finally {
    pr.fetching = false
  }
}

const isFresh = (pr: Watch, now: number) => now - pr.fetchedAt < REFRESH_AFTER

const onPollTick = async (github: GithubState, url: string) => {
  const pr = github.watched.get(url)
  if (pr === undefined) return
  const now = Date.now()
  // Missed ticks mean the window was hidden, so its status is stale.
  const missedTicks = now - pr.lastTickAt > 2 * POLL_TICK
  if ((missedTicks && !isFresh(pr, now)) || now >= pr.dueAt) await fetchPr(github, url, pr)
}

export const refreshPrs = async (github: GithubState, urls: Iterable<string>) => {
  const now = Date.now()
  const stale = [...urls].flatMap((url) => {
    const pr = github.watched.get(url)
    return pr === undefined || isFresh(pr, now) ? [] : [fetchPr(github, url, pr)]
  })
  await Promise.all(stale)
}

export const watchPr = (github: GithubState, url: string, pushedAt?: number) => {
  const pr = github.watched.get(url)
  if (pr !== undefined) {
    if (pushedAt !== undefined) pr.pushedAt = Math.max(pr.pushedAt ?? 0, pushedAt)
    return
  }
  if (github.finished.has(url)) return
  github.watched.set(url, {
    dueAt: 0,
    lastTickAt: 0,
    fetchedAt: 0,
    pushedAt,
    fetching: false,
  })
  github.prTicker.stop ??= github.ctx.poll(
    PR_POLL,
    async () => {
      await Promise.all(
        [...github.watched.keys()].map((watched) =>
          onPollTick(github, watched).catch((error) => report("pull request poll", error)),
        ),
      )
      // Stamped once every fetch is done, so a slow one does not read as a tick missed.
      const now = Date.now()
      for (const pr of github.watched.values()) pr.lastTickAt = now
    },
    { every: POLL_TICK },
  )
}

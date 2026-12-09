import {
  defineServer,
  roleOf,
  type Annotation,
  type AnnotationTarget,
  type Json,
  type ServerContext,
  type Session,
} from "@ivin/plugin-api/server"
import type { IssueAnnotationData, PrAnnotationData } from "@ivin/plugin-api/server"
import { isNotLoggedIn, parseAuthStatus } from "./rules/auth-status.ts"
import {
  isClosedIssue,
  readIssueData,
  readPrData,
  sameData,
  strongerRelation,
} from "./rules/annotation-data.ts"
import {
  bareBranch,
  hasBranchPr,
  pickBranchPr,
  readRepoView,
  type RepoInfo,
} from "./rules/branch-pr.ts"
import { issuesNamedIn } from "./rules/body-issues.ts"
import { createdPrUrls, createsPullRequest, pushesBranch } from "./rules/created-prs.ts"
import {
  classifyGhFailure,
  failureMessage,
  GhError,
  type GhFailure,
  issuesDisabled,
  referencesFailure,
} from "./rules/gh-failure.ts"
import { githubIssueUrl, githubPrUrl } from "./rules/github-url.ts"
import {
  isFinished,
  POLL_EVERY,
  POLL_TICK,
  pollEveryFor,
  PR_VIEW_FIELDS,
  prBodyOf,
  readPrView,
} from "./rules/pr-status.ts"
import { isRecord } from "./rules/is-record.ts"
import { readIssueReference, type IssueReference } from "./rules/issue-reference.ts"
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
} from "./rules/references.ts"
import {
  batches,
  prStatusJson,
  prStatusQuery,
  readPrStatuses,
  STATUS_BATCH,
  type PrStatus,
} from "./rules/reference-statuses.ts"

const SWEEP_EVERY = 60_000
const ISSUE_EVERY = 10 * 60_000
const AFTER_PUSH = 10_000
const REFRESH_AFTER = 5_000
const CACHE_FOR = 5 * 60_000
const REFERENCES_FOR = 2 * 60_000
const SPAWN_BUDGET = 1_500
const REFERENCE_LOOKUPS = 4
const ACCOUNT_SETTING = "ivin.githubUser"
const LOGIN = /^[A-Za-z0-9_][\w.-]*$/

type Relation = PrAnnotationData["relation"]
type Env = { readonly GH_TOKEN: string }

interface Holder {
  readonly session: Session
  readonly annotations: ReadonlyArray<Annotation>
}

type FolderRepository =
  | { readonly session: Session; readonly repo: string }
  | { readonly name: string; readonly failure: GhFailure }

const sessionTarget = (sessionId: string): AnnotationTarget => ({ _tag: "session", sessionId })

const urlOf = (annotation: Annotation): string | null => {
  const data = readPrData(annotation.data)
  return data === null ? null : githubPrUrl(data.url)
}

export const activate = defineServer(async (ctx: ServerContext) => {
  const report = (what: string, error: unknown) =>
    console.warn(`github: ${what}: ${error instanceof Error ? error.message : String(error)}`)

  const fresh = <T>(cache: Map<string, { value: T; at: number }>, key: string): T | undefined => {
    const hit = cache.get(key)
    return hit !== undefined && Date.now() - hit.at < CACHE_FOR ? hit.value : undefined
  }
  const projectAccounts = new Map<string, { value: string | null; at: number }>()
  const tokens = new Map<string, { value: string | null; at: number }>()
  const repos = new Map<string, { value: RepoInfo | null; at: number }>()

  const accountKey = (projectPath: string) => `account:${projectPath}`

  const readProjectAccount = async (projectPath: string): Promise<string | null> => {
    const stored = await ctx.storage.get(accountKey(projectPath))
    const login =
      isRecord(stored) && (typeof stored.login === "string" || stored.login === null)
        ? stored.login
        : await readAccountFromGitConfig(projectPath)
    projectAccounts.set(projectPath, { value: login, at: Date.now() })
    return login
  }

  const readAccountFromGitConfig = async (projectPath: string): Promise<string | null> => {
    try {
      const result = await ctx.exec("git", [
        "-C",
        projectPath,
        "config",
        "--local",
        ACCOUNT_SETTING,
      ])
      return result.exitCode === 0 && result.stdout.trim() !== "" ? result.stdout.trim() : null
    } catch {
      return null
    }
  }

  const tokenOf = async (login: string): Promise<string | null> => {
    const cached = fresh(tokens, login)
    if (cached !== undefined) return cached
    let token: string | null = null
    try {
      const result = await ctx.exec("gh", [
        "auth",
        "token",
        "--hostname",
        "github.com",
        "--user",
        login,
      ])
      if (result.exitCode === 0 && result.stdout.trim() !== "") token = result.stdout.trim()
    } catch {
      token = null
    }
    tokens.set(login, { value: token, at: Date.now() })
    return token
  }

  const envFor = async (projectPath: string): Promise<Env | undefined> => {
    const login = fresh(projectAccounts, projectPath) ?? (await readProjectAccount(projectPath))
    if (login === null) return undefined
    const token = await tokenOf(login)
    return token === null ? undefined : { GH_TOKEN: token }
  }

  const gh = async (args: ReadonlyArray<string>, session: Session): Promise<string> => {
    const env = await envFor(session.projectPath)
    let result
    try {
      result = await ctx.exec("gh", args, {
        cwd: session.workingFolder,
        ...(env === undefined ? {} : { env }),
      })
    } catch (error) {
      throw new GhError(
        classifyGhFailure({ rejected: error instanceof Error ? error.message : String(error) }),
      )
    }
    if (result.exitCode !== 0) throw new GhError(classifyGhFailure({ stderr: result.stderr }))
    return result.stdout
  }

  // null: the folder has no GitHub repository.
  const repoOf = async (session: Session): Promise<RepoInfo | null> => {
    const cached = fresh(repos, session.workingFolder)
    if (cached !== undefined) return cached
    let repo: RepoInfo | null
    try {
      repo = readRepoView(
        await gh(["repo", "view", "--json", "owner,defaultBranchRef,nameWithOwner"], session),
      )
    } catch (error) {
      if (error instanceof GhError && error.failure.kind === "no-repo") repo = null
      else throw error
    }
    repos.set(session.workingFolder, { value: repo, at: Date.now() })
    return repo
  }

  const ownPr = async (sessionId: string, url: string) => {
    const own = await ctx.annotations.list(sessionTarget(sessionId), "pr")
    return own.find((annotation) => urlOf(annotation) === url)
  }

  const writePr = async (
    sessionId: string,
    url: string,
    build: (existing: PrAnnotationData | null) => PrAnnotationData,
  ): Promise<PrAnnotationData> => {
    const existing = await ownPr(sessionId, url)
    const before = existing === undefined ? null : readPrData(existing.data)
    const data = build(before)
    if (existing === undefined || !sameData(existing.data, data)) {
      await ctx.annotations.add(sessionTarget(sessionId), { kind: "pr", data })
    }
    return data
  }

  const holdersOf = async (url: string): Promise<Holder[]> => {
    const holders: Holder[] = []
    for (const session of await ctx.sessions.list()) {
      const annotations = (await ctx.annotations.listAll(sessionTarget(session.id), "pr")).filter(
        (annotation) => urlOf(annotation) === url,
      )
      if (annotations.length > 0) holders.push({ session, annotations })
    }
    return holders
  }

  const relationHeld = (holder: Holder): Relation =>
    holder.annotations.reduce<Relation>((relation, annotation) => {
      const held = readPrData(annotation.data)?.relation
      return held === undefined ? relation : strongerRelation(relation, held)
    }, "referenced")

  const roleHeld = (holder: Holder) =>
    holder.annotations.some((annotation) => {
      const data = readPrData(annotation.data) ?? readIssueData(annotation.data)
      return data !== null && roleOf(data) === "subject"
    })
      ? ("subject" as const)
      : ("related" as const)

  interface Watch {
    readonly stop: () => void
    dueAt: number
    lastTickAt: number
    fetchedAt: number
    pushedAt: number | undefined
    fetching: boolean
  }

  const watched = new Map<string, Watch>()
  const finished = new Set<string>()
  const sessionPushedAt = new Map<string, number>()

  const unwatch = (url: string) => {
    watched.get(url)?.stop()
    watched.delete(url)
  }

  const markError = async (holders: ReadonlyArray<Holder>, url: string, error: unknown) => {
    const message =
      error instanceof GhError
        ? error.message
        : failureMessage(classifyGhFailure({ rejected: String(error) }))
    for (const holder of holders) {
      await writePr(holder.session.id, url, (existing) => ({
        ...(existing ?? { url, relation: relationHeld(holder) }),
        error: message,
      }))
    }
  }

  const fetchPr = async (url: string, pr: Watch) => {
    if (pr.fetching) return
    pr.fetching = true
    try {
      await readPrStatus(url, pr)
    } finally {
      pr.fetching = false
    }
  }

  // A failed lookup keeps the mentions found before.
  const mentionsOf = async (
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
        named.numbers.map((number) => readReferenceIn(session, repo, number)),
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

  const readPrStatus = async (url: string, pr: Watch) => {
    const now = Date.now()
    pr.fetchedAt = now
    pr.dueAt = now + POLL_EVERY
    const holders = await holdersOf(url)
    if (holders.length === 0) {
      unwatch(url)
      return
    }
    let output: string
    try {
      output = await gh(["pr", "view", url, "--json", PR_VIEW_FIELDS], holders[0]!.session)
    } catch (error) {
      await markError(holders, url, error)
      return
    }
    const lastMerge = holders
      .flatMap((holder) => holder.annotations)
      .filter((annotation) => annotation.ns === "github")
      .map((annotation) => readPrData(annotation.data)?.merge)
      .find((merge) => merge !== undefined)
    const view = readPrView(output, lastMerge)
    if (view === null) {
      await markError(holders, url, new GhError({ kind: "other", detail: "" }))
      return
    }
    const lastMentions = holders
      .flatMap((holder) => holder.annotations)
      .findLast((annotation) => readPrData(annotation.data)?.mentions !== undefined)
    const mentions = await mentionsOf(
      holders[0]!.session,
      url,
      prBodyOf(output),
      view.closes ?? [],
      lastMentions === undefined ? [] : (readPrData(lastMentions.data)?.mentions ?? []),
    )
    const fields = { ...view, ...(mentions.length === 0 ? {} : { mentions }) }
    for (const holder of holders) {
      await writePr(holder.session.id, url, (existing) => ({
        url,
        relation: existing?.relation ?? relationHeld(holder),
        role: existing?.role ?? roleHeld(holder),
        ...fields,
      }))
    }
    if (isFinished(fields.state)) {
      unwatch(url)
      finished.add(url)
      return
    }
    pr.dueAt = now + pollEveryFor(fields, now - (pr.pushedAt ?? -Infinity))
  }

  const isFresh = (pr: Watch, now: number) => now - pr.fetchedAt < REFRESH_AFTER

  const onPollTick = async (url: string) => {
    const pr = watched.get(url)
    if (pr === undefined) return
    const now = Date.now()
    // Missed ticks mean the window was hidden, so its status is stale.
    const missedTicks = now - pr.lastTickAt > 2 * POLL_TICK
    pr.lastTickAt = now
    if ((missedTicks && !isFresh(pr, now)) || now >= pr.dueAt) await fetchPr(url, pr)
  }

  const refresh = async (urls: Iterable<string>) => {
    const now = Date.now()
    const stale = [...urls].flatMap((url) => {
      const pr = watched.get(url)
      return pr === undefined || isFresh(pr, now) ? [] : [fetchPr(url, pr)]
    })
    await Promise.all(stale)
  }

  const watch = (url: string, pushedAt?: number) => {
    const pr = watched.get(url)
    if (pr !== undefined) {
      if (pushedAt !== undefined) pr.pushedAt = Math.max(pr.pushedAt ?? 0, pushedAt)
      return
    }
    if (finished.has(url)) return
    watched.set(url, {
      stop: ctx.poll(`github:pr:${url}`, () => onPollTick(url), { every: POLL_TICK }),
      dueAt: 0,
      lastTickAt: 0,
      fetchedAt: 0,
      pushedAt,
      fetching: false,
    })
  }

  const adopt = async (
    session: Session,
    url: string,
    relation: Relation,
    initial: Partial<PrAnnotationData> = {},
  ) => {
    const data = await writePr(session.id, url, (existing) =>
      existing === null
        ? { ...initial, url, relation }
        : {
            ...existing,
            relation: strongerRelation(existing.relation, relation),
            ...(initial.role !== undefined && { role: initial.role }),
          },
    )
    if (isFinished(data.state)) finished.add(url)
    // `gh pr create` may push the branch itself, and a push just before it found no PR to speed up.
    else watch(url, relation === "created" ? Date.now() : sessionPushedAt.get(session.id))
  }

  const seenBranch = new Map<string, string | null>()
  const lookingUp = new Set<string>()

  const lookupBranch = async (session: Session) => {
    if (seenBranch.has(session.id) && seenBranch.get(session.id) === session.branch) return
    if (lookingUp.has(session.id)) return
    lookingUp.add(session.id)
    try {
      const key = `branch:${session.id}`
      const stored = await ctx.storage.get(key)
      if (isRecord(stored) && stored.branch === session.branch) {
        seenBranch.set(session.id, session.branch)
        return
      }
      if (session.branch !== null) {
        const repo = await repoOf(session)
        if (repo !== null && hasBranchPr(session.branch, repo)) {
          const list = await gh(
            [
              "pr",
              "list",
              "--head",
              bareBranch(session.branch),
              "--state",
              "all",
              "--json",
              "url,headRepositoryOwner,state,isDraft,title,updatedAt,baseRefName,headRefName",
              "--limit",
              "20",
            ],
            session,
          )
          const pr = pickBranchPr(list, repo.owner)
          if (pr !== null) {
            const { url, ...initial } = pr
            await adopt(session, url, "branch", initial)
          }
        }
      }
      await ctx.storage.set(key, { branch: session.branch })
      seenBranch.set(session.id, session.branch)
    } finally {
      lookingUp.delete(session.id)
    }
  }

  const readCitation = (annotation: Annotation): number | null =>
    annotation.ns === "ivin" &&
    isRecord(annotation.data) &&
    typeof annotation.data.number === "number" &&
    Number.isInteger(annotation.data.number)
      ? annotation.data.number
      : null

  // Citations resolved before roles existed were stored as `referenced`, which reads as related.
  const backfillRole = async (session: Session, number: number) => {
    const repo = await repoOf(session)
    if (repo === null) return
    const tail = `/${repo.nameWithOwner.toLowerCase()}/`
    for (const kind of ["pr", "issue"] as const) {
      for (const annotation of await ctx.annotations.list(sessionTarget(session.id), kind)) {
        const data = kind === "pr" ? readPrData(annotation.data) : readIssueData(annotation.data)
        if (
          data !== null &&
          data.relation === "referenced" &&
          data.role === undefined &&
          data.url.toLowerCase().includes(tail) &&
          data.url.endsWith(`/${number}`)
        ) {
          await ctx.annotations.add(sessionTarget(session.id), {
            kind,
            data: { ...data, role: "subject" },
          })
        }
      }
    }
  }

  const resolveCitations = async (session: Session) => {
    const citations = await ctx.annotations.listAll(sessionTarget(session.id), "citation")
    const numbers = citations.map(readCitation).filter((number) => number !== null)
    if (numbers.length === 0) return
    const key = `citations:${session.id}`
    const stored = await ctx.storage.get(key)
    const done = new Set(Array.isArray(stored) ? stored : [])
    for (const number of numbers) {
      if (done.has(number)) {
        await backfillRole(session, number)
        continue
      }
      try {
        const repo = await repoOf(session)
        if (repo !== null) {
          const issue: unknown = JSON.parse(
            await gh(["api", `repos/${repo.nameWithOwner}/issues/${number}`], session),
          )
          const link = isRecord(issue) && typeof issue.html_url === "string" ? issue.html_url : ""
          if (isRecord(issue) && issue.pull_request !== undefined && issue.pull_request !== null) {
            const url = githubPrUrl(link)
            if (url !== null) await adopt(session, url, "referenced", { role: "subject" })
          } else {
            const url = githubIssueUrl(link)
            const held = await ctx.annotations.list(sessionTarget(session.id), "issue")
            const exists = held.some(
              (annotation) => isRecord(annotation.data) && annotation.data.url === url,
            )
            if (url !== null && !exists) {
              await ctx.annotations.add(sessionTarget(session.id), {
                kind: "issue",
                data: { url, relation: "referenced", role: "subject" },
              })
            }
          }
        }
      } catch (error) {
        const kind = error instanceof GhError ? error.failure.kind : "other"
        if (kind !== "not-found" && kind !== "no-repo") {
          report(`citation #${number}`, error)
          continue
        }
      }
      done.add(number)
      await ctx.storage.set(key, [...done] as Json)
    }
  }

  const issueFetchedAt = new Map<string, number>()
  const closedIssues = new Set<string>()
  const readingIssues = new Set<string>()

  const issueUrlOf = (annotation: Annotation): string | null => {
    const data = readIssueData(annotation.data)
    return data === null ? null : githubIssueUrl(data.url)
  }

  const issueHolders = async (url: string) => {
    const holders: Holder[] = []
    for (const session of await ctx.sessions.list()) {
      const annotations = (
        await ctx.annotations.listAll(sessionTarget(session.id), "issue")
      ).filter((annotation) => issueUrlOf(annotation) === url)
      if (annotations.length > 0) holders.push({ session, annotations })
    }
    return holders
  }

  // Each answer replaces the title and state; nothing else of the annotation changes.
  const fetchIssue = async (url: string) => {
    if (readingIssues.has(url)) return
    readingIssues.add(url)
    issueFetchedAt.set(url, Date.now())
    try {
      const holders = await issueHolders(url)
      const first = holders[0]
      const path = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)$/.exec(url)
      if (first === undefined || path === null) return
      const output = await withLookupSlot(() =>
        gh(["api", `repos/${path[1]}/issues/${path[2]}`], first.session),
      )
      const issue = readIssueReference(output, path[1]!)
      if (issue === null || issue.kind !== "issue") return
      const state = issue.state
      if (state !== "open" && state !== "completed" && state !== "not_planned") return
      const status = {
        title: issue.title,
        state,
        ...(issue.updatedAt !== null && { activityAt: new Date(issue.updatedAt).toISOString() }),
      } satisfies Partial<IssueAnnotationData>
      for (const holder of holders) {
        const own = (await ctx.annotations.list(sessionTarget(holder.session.id), "issue")).find(
          (annotation) => issueUrlOf(annotation) === url,
        )
        const before = own === undefined ? null : readIssueData(own.data)
        const relation = holder.annotations.reduce<IssueAnnotationData["relation"]>(
          (held, annotation) => readIssueData(annotation.data)?.relation ?? held,
          "referenced",
        )
        const data: IssueAnnotationData = {
          ...(before ?? { url, relation, role: roleHeld(holder) }),
          ...status,
        }
        if (own === undefined || !sameData(own.data, data)) {
          await ctx.annotations.add(sessionTarget(holder.session.id), { kind: "issue", data })
        }
      }
      if (isClosedIssue(state)) closedIssues.add(url)
    } finally {
      readingIssues.delete(url)
    }
  }

  const refreshIssues = async (urls: Iterable<string>, after: number) => {
    const now = Date.now()
    const due = [...new Set(urls)].filter(
      (url) => !closedIssues.has(url) && now - (issueFetchedAt.get(url) ?? -Infinity) >= after,
    )
    await Promise.all(due.map((url) => fetchIssue(url).catch((error) => report("issue", error))))
  }

  const issueUrlsOf = async (sessions: ReadonlyArray<Session>) => {
    const urls: string[] = []
    for (const session of sessions) {
      for (const annotation of await ctx.annotations.listAll(sessionTarget(session.id), "issue")) {
        const url = issueUrlOf(annotation)
        const state = readIssueData(annotation.data)?.state
        if (url === null) continue
        if (isClosedIssue(state)) closedIssues.add(url)
        else urls.push(url)
      }
    }
    return urls
  }

  const sweep = async () => {
    for (const session of await ctx.sessions.list()) {
      await lookupBranch(session).catch((error) => report("branch lookup", error))
      const links = await ctx.annotations.listAll(sessionTarget(session.id), "pr")
      for (const link of links) {
        const url = urlOf(link)
        if (url === null || finished.has(url)) continue
        const over = links.some(
          (other) => urlOf(other) === url && isFinished(readPrData(other.data)?.state),
        )
        if (over) finished.add(url)
        else watch(url)
      }
      await resolveCitations(session).catch((error) => report("citations", error))
    }
    await refreshIssues(await issueUrlsOf(await ctx.sessions.list()), ISSUE_EVERY)
  }

  let sweeping: Promise<void> | null = null
  let again = false
  const sweepOnce = (): Promise<void> => {
    if (sweeping !== null) {
      again = true
      return sweeping
    }
    sweeping = (async () => {
      do {
        again = false
        await sweep()
      } while (again)
    })()
      .catch((error) => report("sweep", error))
      .finally(() => {
        sweeping = null
      })
    return sweeping
  }

  ctx.sessions.onCreated((session) => {
    lookupBranch(session).catch((error) => report("branch lookup", error))
  })
  ctx.sessions.onChanged((session) => {
    lookupBranch(session).catch((error) => report("branch lookup", error))
  })

  const speedUpAfterPush = async (session: Session) => {
    const now = Date.now()
    sessionPushedAt.set(session.id, now)
    for (const link of await ctx.annotations.listAll(sessionTarget(session.id), "pr")) {
      const url = urlOf(link)
      const pr = url === null ? undefined : watched.get(url)
      if (pr === undefined) continue
      pr.pushedAt = now
      pr.dueAt = Math.min(pr.dueAt, now + AFTER_PUSH)
    }
  }

  const creating = new Map<string, Set<string>>()
  const pushing = new Map<string, Set<string>>()
  const track = (calls: Map<string, Set<string>>, sessionId: string, toolCallId: string) =>
    calls.set(sessionId, (calls.get(sessionId) ?? new Set()).add(toolCallId))

  ctx.transcript.onEvent((session, event) => {
    const toolCallId = event.toolCallId
    if (typeof toolCallId !== "string") return
    if (event.type === "tool_call") {
      if (typeof event.name === "string" && createsPullRequest(event.name, event.input)) {
        track(creating, session.id, toolCallId)
      }
      if (pushesBranch(event.input)) track(pushing, session.id, toolCallId)
    } else if (event.type === "tool_result") {
      if (pushing.get(session.id)?.delete(toolCallId) === true && event.isError !== true) {
        speedUpAfterPush(session).catch((error) => report("push", error))
      }
      const calls = creating.get(session.id)
      if (calls === undefined || !calls.delete(toolCallId)) return
      if (event.isError === true || typeof event.output !== "string") return
      for (const url of createdPrUrls(event.output)) {
        adopt(session, url, "created").catch((error) => report("created pull request", error))
      }
    }
  })

  ctx.commands.register("github.accounts", async () => {
    let result
    try {
      result = await ctx.exec("gh", ["auth", "status"])
    } catch (error) {
      const failure = classifyGhFailure({ rejected: String(error) })
      return {
        error: failureMessage(failure),
        ...(failure.kind === "missing" && { missing: true }),
      }
    }
    const output = `${result.stdout}\n${result.stderr}`
    const accounts = parseAuthStatus(output)
    if (accounts.length === 0 && !isNotLoggedIn(output)) {
      return { error: failureMessage(classifyGhFailure({ stderr: result.stderr })) }
    }
    return {
      accounts: accounts.map(({ host, login, active }) => ({ host, login, active })),
    }
  })

  const projectPathOf = (args: Json): string => {
    if (isRecord(args) && typeof args.projectPath === "string" && args.projectPath !== "") {
      return args.projectPath
    }
    throw new Error("A project path is required.")
  }

  ctx.commands.register("github.refresh", async (args) => {
    const sessionId = isRecord(args) && typeof args.sessionId === "string" ? args.sessionId : null
    if (sessionId === null) {
      await Promise.all([
        refresh(watched.keys()),
        refreshIssues(await issueUrlsOf(await ctx.sessions.list()), REFRESH_AFTER),
      ])
      return null
    }
    const links = await ctx.annotations.listAll(sessionTarget(sessionId), "pr")
    const session = await ctx.sessions.get(sessionId)
    await Promise.all([
      refresh(new Set(links.map(urlOf).filter((url) => url !== null))),
      refreshIssues(await issueUrlsOf(session === undefined ? [] : [session]), REFRESH_AFTER),
    ])
    return null
  })

  const issueReferences = new Map<string, { value: IssueReference | null; at: number }>()
  const readingReferences = new Map<string, Promise<IssueReference | null>>()
  let lookups = 0
  const waitingLookups: Array<() => void> = []

  const withLookupSlot = async <T>(run: () => Promise<T>): Promise<T> => {
    if (lookups >= REFERENCE_LOOKUPS) await new Promise<void>((go) => waitingLookups.push(go))
    else lookups += 1
    try {
      return await run()
    } finally {
      const next = waitingLookups.shift()
      if (next === undefined) lookups -= 1
      else next()
    }
  }

  // null: no issue or pull request with that number in the repository.
  const readReferenceIn = async (session: Session, repo: string, number: number) => {
    const key = `${repo.toLowerCase()}#${number}`
    const cached = fresh(issueReferences, key)
    if (cached !== undefined) return cached
    const reading = readingReferences.get(key)
    if (reading !== undefined) return reading
    const read = withLookupSlot(async () => {
      try {
        const output = await gh(["api", `repos/${repo}/issues/${number}`], session)
        return readIssueReference(output, repo)
      } catch (error) {
        if (error instanceof GhError && error.failure.kind === "not-found") return null
        throw error
      }
    })
      .then((value) => {
        issueReferences.set(key, { value, at: Date.now() })
        return value
      })
      .finally(() => readingReferences.delete(key))
    readingReferences.set(key, read)
    return read
  }

  // null: no repository, or no issue or pull request with that number in it.
  const readReference = async (session: Session, number: number) => {
    const repo = await repoOf(session)
    return repo === null ? null : readReferenceIn(session, repo.nameWithOwner, number)
  }

  ctx.commands.register("github.reference", async (args) => {
    const sessionId = isRecord(args) && typeof args.sessionId === "string" ? args.sessionId : null
    const number = isRecord(args) ? args.number : undefined
    const url = isRecord(args) && typeof args.url === "string" ? args.url : null
    const target =
      url === null
        ? null
        : /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)$/.exec(
            githubIssueUrl(url) ?? githubPrUrl(url) ?? "",
          )
    const byNumber = typeof number === "number" && Number.isSafeInteger(number)
    if (sessionId === null || (!byNumber && target === null)) {
      throw new Error("A session id and an issue number or URL are required.")
    }
    const session = await ctx.sessions.get(sessionId)
    if (session === undefined) return null
    if (target === null) {
      const reference = await readReference(session, number as number)
      return reference === null ? null : { ...reference, otherRepository: false }
    }
    const [reference, repo] = await Promise.all([
      readReferenceIn(session, target[1]!, Number(target[2])),
      repoOf(session).catch(() => null),
    ])
    if (reference === null) return null
    return { ...reference, otherRepository: repo?.nameWithOwner.toLowerCase() !== target[1] }
  })

  const references = new Map<string, { value: ReadonlyArray<Reference>; at: number }>()
  const listReferences = async (
    session: Session,
    repo: string,
    kind: ReferenceKind,
    state: "open" | "closed",
  ): Promise<ReadonlyArray<Reference>> => {
    const key = `${repo}:${kind}:${state}`
    const hit = references.get(key)
    if (hit !== undefined && Date.now() - hit.at < REFERENCES_FOR) return hit.value
    const args = [kind === "pr" ? "pr" : "issue", "list", "--repo", repo, "--state", state]
    let value: ReadonlyArray<Reference>
    try {
      const output = await gh(
        [...args, "--limit", String(REFERENCES_LIMIT), "--json", referenceFields(kind)],
        session,
      )
      value = readReferences(output, kind)
    } catch (error) {
      if (!(error instanceof GhError && kind === "issue" && issuesDisabled(error.failure)))
        throw error
      value = []
    }
    references.set(key, { value, at: Date.now() })
    return value
  }

  // No `repositoryFolders`: gh runs in the working folder.
  const referencesSessions = async (args: Json): Promise<ReadonlyArray<Session>> => {
    const sessionId = isRecord(args) && typeof args.sessionId === "string" ? args.sessionId : null
    const session = sessionId === null ? undefined : await ctx.sessions.get(sessionId)
    if (session === undefined) throw new Error("A session id is required.")
    const folders = isRecord(args) ? args.repositoryFolders : undefined
    if (!Array.isArray(folders) || folders.length === 0) return [session]
    return folders
      .filter((folder): folder is string => typeof folder === "string" && folder.startsWith("/"))
      .map((folder) => ({ ...session, workingFolder: folder }))
  }

  // Two folders can share a remote; a failed `gh repo view` is named after its folder.
  const repositoriesOf = async (sessions: ReadonlyArray<Session>) => {
    const read = await Promise.all(
      sessions.map(async (session): Promise<FolderRepository | null> => {
        try {
          const repo = await repoOf(session)
          return repo === null ? null : { session, repo: repo.nameWithOwner }
        } catch (error) {
          if (!(error instanceof GhError)) throw error
          const folder = session.workingFolder
          return { name: folder.slice(folder.lastIndexOf("/") + 1), failure: error.failure }
        }
      }),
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
  ctx.commands.register("github.references", async (args) => {
    const repositories = await repositoriesOf(await referencesSessions(args))
    const read = await Promise.all(
      repositories.map(async (entry) => {
        if (!("repo" in entry)) return { name: entry.name, error: referencesFailure(entry.failure) }
        try {
          const lists = await Promise.all(
            REFERENCE_LISTS.map(async ({ kind, state }) => {
              const items = await listReferences(entry.session, entry.repo, kind, state)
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
  })

  const statuses = new Map<string, { value: ReadonlyArray<PrStatus>; at: number }>()
  const readStatuses = async (session: Session, repo: string, numbers: ReadonlyArray<number>) => {
    const [owner, name] = repo.split("/")
    const read = await Promise.allSettled(
      batches(numbers, STATUS_BATCH).map(async (batch) =>
        readPrStatuses(
          await gh(
            [
              "api",
              "graphql",
              "-f",
              `query=${prStatusQuery(batch)}`,
              "-f",
              `owner=${owner}`,
              "-f",
              `name=${name}`,
            ],
            session,
          ),
        ),
      ),
    )
    const value = read.flatMap((batch) => (batch.status === "fulfilled" ? batch.value : []))
    if (read.every((batch) => batch.status === "fulfilled")) {
      statuses.set(repo, { value, at: Date.now() })
    }
    return value
  }

  const statusesIn = async (session: Session, repo: string) => {
    const hit = statuses.get(repo)
    if (hit !== undefined && Date.now() - hit.at < REFERENCES_FOR) return hit.value
    try {
      const open = await listReferences(session, repo, "pr", "open")
      return await readStatuses(
        session,
        repo,
        open.map((pr) => pr.number),
      )
    } catch (error) {
      if (!(error instanceof GhError)) throw error
      return []
    }
  }

  ctx.commands.register("github.referenceStatuses", async (args) => {
    const repositories = await repositoriesOf(await referencesSessions(args))
    const read = await Promise.all(
      repositories.map(async (entry) =>
        "repo" in entry
          ? (await statusesIn(entry.session, entry.repo)).map((status) => ({
              repository: entry.repo,
              ...(prStatusJson(status) as Record<string, Json>),
            }))
          : [],
      ),
    )
    return { statuses: read.flat() }
  })

  ctx.commands.register("github.projectAccount", async (args) => ({
    login: await readProjectAccount(projectPathOf(args)),
  }))

  ctx.commands.register("github.setProjectAccount", async (args) => {
    const projectPath = projectPathOf(args)
    const login = isRecord(args) ? args.login : undefined
    if (login !== null && (typeof login !== "string" || !LOGIN.test(login))) {
      throw new Error("The account must be a gh login or null.")
    }
    await ctx.storage.set(accountKey(projectPath), { login })
    projectAccounts.set(projectPath, { value: login, at: Date.now() })
    return { login }
  })

  ctx.harness.beforeSpawn(async ({ sessionId }) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const budget = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), SPAWN_BUDGET)
    })
    const env = (async () => {
      const session = await ctx.sessions.get(sessionId)
      return session === undefined ? undefined : envFor(session.projectPath)
    })().catch(() => undefined)
    const found = await Promise.race([env, budget])
    clearTimeout(timer)
    return found === undefined ? undefined : { env: found }
  })

  ctx.poll("github:sweep", sweepOnce, { every: SWEEP_EVERY })
  void sweepOnce()
})

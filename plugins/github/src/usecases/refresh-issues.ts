import type { IssueAnnotationData, Session } from "@ivin/plugin-api/server"
import { isClosedIssue, readIssueData, sameData } from "../rules/annotation-data.ts"
import { issueUrlOf, roleHeld, sessionTarget, type Holder } from "../rules/holders.ts"
import { readIssueReference } from "../rules/issue-reference.ts"
import { gh } from "./gh.ts"
import { withLookupSlot } from "./read-reference.ts"
import { report, type GithubState } from "./state.ts"

const issueHolders = async ({ ctx }: GithubState, url: string) => {
  const holders: Holder[] = []
  for (const session of await ctx.sessions.list()) {
    const annotations = (await ctx.annotations.listAll(sessionTarget(session.id), "issue")).filter(
      (annotation) => issueUrlOf(annotation) === url,
    )
    if (annotations.length > 0) holders.push({ session, annotations })
  }
  return holders
}

// Each answer replaces the title and state; nothing else of the annotation changes.
const fetchIssue = async (github: GithubState, url: string) => {
  const { ctx, readingIssues } = github
  if (readingIssues.has(url)) return
  readingIssues.add(url)
  github.issueFetchedAt.set(url, Date.now())
  try {
    const holders = await issueHolders(github, url)
    const first = holders[0]
    const path = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)$/.exec(url)
    if (first === undefined || path === null) return
    const output = await withLookupSlot(github, () =>
      gh(github, ["api", `repos/${path[1]}/issues/${path[2]}`], first.session),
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
    if (isClosedIssue(state)) github.closedIssues.add(url)
  } finally {
    readingIssues.delete(url)
  }
}

// Reads again each open issue last read at least `after` ms ago.
export const refreshIssues = async (github: GithubState, urls: Iterable<string>, after: number) => {
  const now = Date.now()
  const due = [...new Set(urls)].filter(
    (url) =>
      !github.closedIssues.has(url) && now - (github.issueFetchedAt.get(url) ?? -Infinity) >= after,
  )
  await Promise.all(
    due.map((url) => fetchIssue(github, url).catch((error) => report("issue", error))),
  )
}

export const openIssueUrls = async (github: GithubState, sessions: ReadonlyArray<Session>) => {
  const urls: string[] = []
  for (const session of sessions) {
    for (const annotation of await github.ctx.annotations.listAll(
      sessionTarget(session.id),
      "issue",
    )) {
      const url = issueUrlOf(annotation)
      const state = readIssueData(annotation.data)?.state
      if (url === null) continue
      if (isClosedIssue(state)) github.closedIssues.add(url)
      else urls.push(url)
    }
  }
  return urls
}

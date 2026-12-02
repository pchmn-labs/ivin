import { expect, test } from "vitest"
import type { IssueAnnotationData, PrAnnotationData } from "@ivin/plugin-api/ui"
import {
  badgeOf,
  errorsOf,
  fallbackTitle,
  groupIssues,
  groupPrs,
  nestedIssuesOf,
  pillsOf,
  tileOf,
  workItemsOf,
  type Pr,
} from "./work-items.ts"

const url = (n: number) => `https://github.com/acme/shop/pull/${n}`

const source = (id: string, data: Partial<PrAnnotationData> & { url: string }) => ({
  id,
  data: { relation: "created", ...data } as PrAnnotationData,
})

const pr = (fields: Partial<Pr> = {}): Pr => ({
  url: url(1),
  role: "subject",
  closes: [],
  mentions: [],
  reviewed: false,
  annotationIds: ["a"],
  ...fields,
})

const issueUrl = (n: number) => `https://github.com/acme/shop/issues/${n}`
const issueSource = (id: string, data: Partial<IssueAnnotationData> & { url: string }) => ({
  id,
  data: { relation: "created", ...data } as IssueAnnotationData,
})

test("annotations of one url are one pull request, with the status of the one that has a state", () => {
  const [only, ...rest] = groupPrs([
    source("cli", { url: url(1), title: "From the CLI" }),
    source("gh", { url: url(1), relation: "branch", state: "open", checks: "passing" }),
  ])
  expect(rest).toEqual([])
  expect(only).toMatchObject({
    state: "open",
    checks: "passing",
    title: "From the CLI",
    annotationIds: ["cli", "gh"],
  })
})

test("the title of the status annotation wins over another namespace's", () => {
  const [only] = groupPrs([
    source("cli", { url: url(1), title: "Old" }),
    source("gh", { url: url(1), state: "open", title: "New" }),
  ])
  expect(only?.title).toBe("New")
})

test("pull requests are ordered open, draft, merged, closed, unknown, then by latest activity", () => {
  const ordered = groupPrs([
    source("a", { url: url(1), state: "closed" }),
    source("b", { url: url(2), state: "open", activityAt: "2026-01-01T00:00:00Z" }),
    source("c", { url: url(3) }),
    source("d", { url: url(4), state: "open", activityAt: "2026-02-01T00:00:00Z" }),
    source("e", { url: url(5), state: "merged" }),
    source("f", { url: url(6), state: "draft" }),
  ])
  expect(ordered.map((p) => p.url)).toEqual([url(4), url(2), url(6), url(5), url(1), url(3)])
})

test("the corner dot reports the worst of the open and draft pull requests", () => {
  const ready = pr({ state: "open", merge: "ready" })
  const running = pr({ state: "open", checks: "pending", merge: "ready" })
  expect(tileOf([ready, pr({ state: "draft", merge: "conflict" })]).dot).toBe("danger")
  expect(tileOf([running, pr({ state: "open", checks: "failing" })]).dot).toBe("danger")
  expect(tileOf([pr({ state: "open", checks: "failing" })]).tone).toBe("hue-0")
  expect(tileOf([ready, running]).dot).toBe("attention")
  expect(tileOf([ready, pr({ state: "open", review: "review_required" })]).dot).toBe("accent")
  expect(tileOf([pr({ state: "open", review: "review_required" })]).dot).toBeUndefined()
})

test("a draft is never ready to merge, and a merged pull request has no dot", () => {
  expect(tileOf([pr({ state: "draft", merge: "ready" })]).dot).toBeUndefined()
  expect(tileOf([pr({ state: "merged", merge: "conflict" })]).dot).toBeUndefined()
})

test("the second pill says why an open pull request cannot merge, or that it can", () => {
  const second = (fields: Partial<Pr>) => pillsOf(pr({ state: "open", ...fields }))[0]
  expect(second({ merge: "conflict", review: "changes_requested" })?.text).toBe("Has conflicts")
  expect(second({ review: "changes_requested", merge: "ready" })?.text).toBe("Changes requested")
  expect(second({ review: "review_required" })?.text).toBe("Review required")
  expect(second({ merge: "ready", review: "approved" })?.text).toBe("Ready to merge")
  expect(second({ merge: "blocked", review: "approved" })).toBeUndefined()
})

test("a draft has its checks pill and a conflict pill only, and a merged or closed pull request none", () => {
  expect(
    pillsOf(pr({ state: "draft", checks: "passing", merge: "conflict" })).map((p) => p.text),
  ).toEqual(["Checks passed", "Has conflicts"])
  expect(
    pillsOf(pr({ state: "draft", checks: "passing", review: "review_required" })).map(
      (p) => p.text,
    ),
  ).toEqual(["Checks passed"])
  expect(pillsOf(pr({ state: "merged", checks: "passing" }))).toEqual([])
  expect(pillsOf(pr({ state: "closed", merge: "conflict" }))).toEqual([])
})

test("an error shown by several pull requests is listed once", () => {
  expect(errorsOf([pr({ error: "gh failed" }), pr({ error: "gh failed" }), pr()])).toEqual([
    "gh failed",
  ])
})

test("a pull request with no title is named by its repository and number", () => {
  expect(fallbackTitle(url(7))).toBe("acme/shop#7")
  expect(fallbackTitle("https://example.com/x")).toBe("https://example.com/x")
})

test("an annotation with no role is related when referenced and a subject otherwise", () => {
  const [referenced, created] = groupPrs([
    source("a", { url: url(1), relation: "referenced" }),
    source("b", { url: url(2), relation: "branch" }),
  ])
  expect(referenced?.role).toBe("related")
  expect(created?.role).toBe("subject")
})

test("when annotations of one url disagree, subject wins", () => {
  const [only] = groupPrs([
    source("a", { url: url(1), relation: "referenced" }),
    source("b", { url: url(1), relation: "referenced", role: "subject" }),
  ])
  expect(only?.role).toBe("subject")
  const [issue] = groupIssues([
    issueSource("c", { url: issueUrl(1), relation: "referenced", role: "subject" }),
    issueSource("d", { url: issueUrl(1), relation: "referenced" }),
  ])
  expect(issue?.role).toBe("subject")
})

test("an explicit role beats the relation", () => {
  const [only] = groupPrs([source("a", { url: url(1), relation: "created", role: "related" })])
  expect(only?.role).toBe("related")
})

test("issues are grouped by url, open first, and take their fields from any annotation", () => {
  const issues = groupIssues([
    issueSource("a", { url: issueUrl(1), state: "completed" }),
    issueSource("b", { url: issueUrl(2), title: "Open one", state: "open" }),
    issueSource("c", { url: issueUrl(2), relation: "resolved" }),
  ])
  expect(issues.map((issue) => issue.url)).toEqual([issueUrl(2), issueUrl(1)])
  expect(issues[0]).toMatchObject({ title: "Open one", annotationIds: ["b", "c"] })
})

const items = (prs: Parameters<typeof workItemsOf>[0], issues: Parameters<typeof workItemsOf>[1]) =>
  badgeOf(workItemsOf(prs, issues))

const issue = (fields: Partial<ReturnType<typeof groupIssues>[number]> = {}) => ({
  url: issueUrl(1),
  role: "subject" as const,
  annotationIds: ["i"],
  ...fields,
})

test("the tab shows the lead subject pull request, then the subject issue, else nothing", () => {
  expect(items([pr({ state: "merged" })], [issue({ state: "open" })])?.tile.icon).toBe("git-merge")
  expect(items([], [issue({ state: "open" })])?.tile).toMatchObject({
    icon: "issue-open",
    tone: "hue-0",
    label: "Issue, open",
  })
  expect(items([], [issue({ state: "completed" })])?.tile).toMatchObject({
    icon: "circle-check",
    tone: "hue-3",
  })
  expect(items([], [issue({ state: "not_planned" })])?.tile.tone).toBe("muted")
  expect(items([], [issue()])?.tile.icon).toBe("issue-open")
})

test("a related item never shows on the tab, and +n counts the other subjects", () => {
  expect(items([pr({ role: "related", state: "open" })], [issue({ role: "related" })])).toBeNull()
  expect(items([pr({ state: "open" }), pr({ role: "related" })], [issue(), issue()])?.others).toBe(
    2,
  )
  expect(items([], [issue(), issue()])?.others).toBe(1)
})

test("a reviewed pull request carries a Reviewed pill, merged or not", () => {
  expect(pillsOf(pr({ state: "merged", reviewed: true })).map((p) => p.text)).toEqual(["Reviewed"])
  expect(
    pillsOf(pr({ state: "open", checks: "passing", reviewed: true })).map((p) => p.text),
  ).toEqual(["Checks passed", "Reviewed"])
  expect(groupPrs([source("a", { url: url(1), relation: "reviewed" })])[0]?.reviewed).toBe(true)
})

test("an issue with no title is named by its repository and number", () => {
  expect(fallbackTitle(issueUrl(7))).toBe("acme/shop#7")
})

test("an issue a pull request closes shows under it, and not among the issues or in +n", () => {
  const closing = pr({ closes: [issueUrl(1)] })
  const shown = workItemsOf([closing], [issue({ url: issueUrl(1) }), issue({ url: issueUrl(2) })])
  expect(shown.subjectIssues.map((i) => i.url)).toEqual([issueUrl(2)])
  expect(badgeOf(shown)?.others).toBe(1)
})

test("a mention shows only for an issue the session links, and a closed issue is never a mention", () => {
  const named = pr({ closes: [issueUrl(1)], mentions: [issueUrl(1), issueUrl(2), issueUrl(3)] })
  expect(nestedIssuesOf(named, new Set([issueUrl(2)]))).toEqual([
    { url: issueUrl(1), verb: "Closes" },
    { url: issueUrl(2), verb: "Mentions" },
  ])
})

test("an issue closed by two pull requests shows under each", () => {
  const linked = new Set<string>()
  const both = [pr({ closes: [issueUrl(1)] }), pr({ url: url(2), closes: [issueUrl(1)] })]
  expect(both.map((p) => nestedIssuesOf(p, linked).length)).toEqual([1, 1])
})

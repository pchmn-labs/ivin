import { describe, expect, it } from "vitest"
import {
  ISSUE_REFERENCE,
  ISSUE_URL,
  plainExcerpt,
  readIssueReference,
  referenceTarget,
  REPOSITORY_REFERENCE,
} from "./issue-reference.ts"

const matches = (text: string) => text.match(new RegExp(ISSUE_REFERENCE.source, "g")) ?? []

describe("ISSUE_REFERENCE", () => {
  it("finds numbers written as #N", () => {
    expect(matches("see #45, (#7) and #12.")).toEqual(["#45", "#7", "#12"])
  })

  it("leaves a number inside a word, an entity, a URL fragment or a heading mark", () => {
    expect(matches("a#4 &#38; https://x.dev/#5 ##6 #0 #12ab")).toEqual([])
  })
})

describe("REPOSITORY_REFERENCE", () => {
  const named = (text: string) => text.match(new RegExp(REPOSITORY_REFERENCE.source, "g")) ?? []

  it("finds owner/repo#N, which #N alone leaves, and reads it as the issue's URL", () => {
    expect(named("see acme/web.app#12, and #4")).toEqual(["acme/web.app#12"])
    expect(matches("see acme/web#12")).toEqual([])
    expect(referenceTarget("acme/web#12")).toBe("https://github.com/acme/web/issues/12")
  })

  it("leaves one inside a path or a URL", () => {
    expect(named("src/a/b#3 https://github.com/a/b#4")).toEqual([])
  })
})

describe("ISSUE_URL", () => {
  const urls = (text: string) => text.match(new RegExp(ISSUE_URL.source, "gi")) ?? []

  it("finds an issue or pull request URL, before sentence punctuation", () => {
    expect(
      urls(
        "see https://github.com/acme/widgets/issues/45. and (http://www.github.com/a/b/pull/7) www.github.com/a/b/issues/8",
      ),
    ).toEqual([
      "https://github.com/acme/widgets/issues/45",
      "http://www.github.com/a/b/pull/7",
      "www.github.com/a/b/issues/8",
    ])
  })

  it("leaves a URL with more after the number", () => {
    expect(
      urls(
        "https://github.com/a/b/pull/7/files https://github.com/a/b/issues/8#issuecomment-1 https://github.com/a/b/issues/9?x=1 https://github.com/a/b/issues/10.md",
      ),
    ).toEqual([])
  })
})

const issue = (fields: Record<string, unknown>) =>
  JSON.stringify({
    number: 45,
    title: "Ideas",
    html_url: "https://github.com/acme/widgets/issues/45",
    state: "open",
    ...fields,
  })

describe("readIssueReference", () => {
  it("reads an issue", () => {
    expect(
      readIssueReference(
        issue({
          body: "## Plan\n- [ ] Ship **it**",
          user: { login: "paul" },
          updated_at: "2026-11-25T10:00:00Z",
          labels: [{ name: "needs-triage", color: "fbca04" }, { name: "no colour" }],
        }),
        "acme/widgets",
      ),
    ).toEqual({
      url: "https://github.com/acme/widgets/issues/45",
      repo: "acme/widgets",
      number: 45,
      kind: "issue",
      state: "open",
      title: "Ideas",
      excerpt: "Plan Ship it",
      author: "paul",
      updatedAt: Date.parse("2026-11-25T10:00:00Z"),
      labels: [{ name: "needs-triage", color: "#fbca04" }, { name: "no colour" }],
    })
  })

  it.each([
    [{ state: "closed", state_reason: "completed" }, "issue", "completed"],
    [{ state: "closed", state_reason: "not_planned" }, "issue", "not_planned"],
    [{ pull_request: { merged_at: null } }, "pr", "open"],
    [{ pull_request: { merged_at: null }, draft: true }, "pr", "draft"],
    [{ pull_request: { merged_at: "2026-11-25T10:00:00Z" }, state: "closed" }, "pr", "merged"],
    [{ pull_request: { merged_at: null }, state: "closed" }, "pr", "closed"],
  ])("reads the kind and state of %j", (fields, kind, state) => {
    expect(readIssueReference(issue(fields), "acme/widgets")).toMatchObject({ kind, state })
  })

  it("is null for output it cannot read", () => {
    expect(readIssueReference("not json", "acme/widgets")).toBeNull()
    expect(readIssueReference(JSON.stringify({ message: "Not Found" }), "acme/widgets")).toBeNull()
  })
})

describe("plainExcerpt", () => {
  it("drops comments, code, links and markup", () => {
    expect(
      plainExcerpt(
        "<!-- hidden -->\n> Quote with [a link](https://x)\n```ts\ncode\n```\n1. `step`",
      ),
    ).toBe("Quote with a link step")
  })
})

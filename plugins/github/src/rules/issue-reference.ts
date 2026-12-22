import type { GithubReference, IconName, ReferenceChipProps, Tone } from "@ivin/plugin-api/ui"
import { isRecord } from "./is-record.ts"
import { labelColor } from "./label-color.ts"

// `#45`, not inside a word, an HTML entity (`&#38;`), a URL's fragment or `##`.
export const ISSUE_REFERENCE = /(?<![\w&/#])#[1-9]\d{0,8}\b/

// `owner/repo#45`, not inside a path or a URL.
export const REPOSITORY_REFERENCE = /(?<![\w&/#.-])[\w.-]+\/[\w.-]+#[1-9]\d{0,8}\b/

// Nothing after the number but sentence punctuation, so `/files` or `#issuecomment-…` stay links.
export const ISSUE_URL =
  /(?<![\w/.])(?:https?:\/\/(?:www\.)?|www\.)github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull)\/[1-9]\d{0,8}(?![\w/#?=&%-]|\.\w)/i

export const referenceNumber = (text: string): number | null => {
  const number = Number(text.slice(1))
  return Number.isSafeInteger(number) && number > 0 ? number : null
}

// The number of `#45`, or the URL, which `owner/repo#45` becomes.
export const referenceTarget = (text: string): number | string | null => {
  if (text.startsWith("#")) return referenceNumber(text)
  const named = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(text)
  if (named !== null) return `https://github.com/${named[1]}/issues/${named[2]}`
  const url = /^https?:\/\//i.test(text) ? text : `https://${text}`
  return URL.canParse(url) ? url : null
}

type StateOf<K extends GithubReference["kind"]> = Extract<GithubReference, { kind: K }>["state"]

type WithoutRepositoryTest<T> = T extends unknown ? Omit<T, "otherRepository"> : never

export type IssueReference = WithoutRepositoryTest<GithubReference>

const EXCERPT_LENGTH = 280

export const plainExcerpt = (body: string): string =>
  body
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ x]\]\s+)?|\d+\.\s+)/gim, "")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, EXCERPT_LENGTH)

const stateOf = (issue: Record<string, unknown>, pr: boolean) => {
  if (pr) {
    const pull = isRecord(issue.pull_request) ? issue.pull_request : {}
    const kind = "pr" as const
    if (typeof pull.merged_at === "string") return { kind, state: "merged" as const }
    if (issue.state === "closed") return { kind, state: "closed" as const }
    return { kind, state: issue.draft === true ? ("draft" as const) : ("open" as const) }
  }
  const kind = "issue" as const
  if (issue.state !== "closed") return { kind, state: "open" as const }
  return issue.state_reason === "not_planned"
    ? { kind, state: "not_planned" as const }
    : { kind, state: "completed" as const }
}

// The output of `gh api repos/<repo>/issues/<number>`, which answers pull requests too.
export const readIssueReference = (output: string, repo: string): IssueReference | null => {
  let issue: unknown
  try {
    issue = JSON.parse(output)
  } catch {
    return null
  }
  if (!isRecord(issue) || typeof issue.number !== "number" || typeof issue.title !== "string") {
    return null
  }
  if (typeof issue.html_url !== "string") return null
  // GitHub's own casing, where a URL written by hand may differ.
  const named = /^https:\/\/github\.com\/([^/]+\/[^/]+)\//.exec(issue.html_url)?.[1] ?? repo
  const pr = issue.pull_request !== undefined && issue.pull_request !== null
  const updatedAt = typeof issue.updated_at === "string" ? Date.parse(issue.updated_at) : NaN
  return {
    url: issue.html_url,
    repo: named,
    number: issue.number,
    ...stateOf(issue, pr),
    title: issue.title,
    excerpt: typeof issue.body === "string" ? plainExcerpt(issue.body) : "",
    author: isRecord(issue.user) && typeof issue.user.login === "string" ? issue.user.login : null,
    updatedAt: Number.isNaN(updatedAt) ? null : updatedAt,
    labels: Array.isArray(issue.labels)
      ? issue.labels.flatMap((label) =>
          isRecord(label) && typeof label.name === "string"
            ? [{ name: label.name, ...labelColor(label.color) }]
            : [],
        )
      : [],
  }
}

type Look = { readonly icon: IconName; readonly tone: Tone; readonly label: string }

const ISSUE_LOOK: Record<StateOf<"issue">, Look> = {
  open: { icon: "issue-open", tone: "hue-0", label: "Open" },
  completed: { icon: "circle-check", tone: "hue-3", label: "Closed" },
  not_planned: { icon: "issue-not-planned", tone: "muted", label: "Not planned" },
}

// The pull request status tile's icons and colours.
const PR_LOOK: Record<StateOf<"pr">, Look> = {
  open: { icon: "git-pull-request", tone: "hue-0", label: "Open" },
  draft: { icon: "git-pull-request-draft", tone: "muted", label: "Draft" },
  merged: { icon: "git-merge", tone: "hue-3", label: "Merged" },
  closed: { icon: "git-pull-request-closed", tone: "hue-4", label: "Closed" },
}

export const referenceChip = (reference: GithubReference): ReferenceChipProps => {
  const look = reference.kind === "pr" ? PR_LOOK[reference.state] : ISSUE_LOOK[reference.state]
  return {
    icon: look.icon,
    tone: look.tone,
    label: reference.otherRepository
      ? `${reference.repo}#${reference.number}`
      : `${reference.kind === "pr" ? "PR" : "Issue"} #${reference.number}`,
    href: reference.url,
    card: {
      source: `${reference.repo} · #${reference.number}`,
      state: look.label,
      title: reference.title,
      excerpt: reference.excerpt,
      ...(reference.author !== null && { author: reference.author }),
      ...(reference.updatedAt !== null && {
        updatedAt: { epochMilliseconds: reference.updatedAt },
      }),
      labels: reference.labels,
    },
  }
}

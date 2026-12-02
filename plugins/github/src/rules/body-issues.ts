import { githubIssueUrl } from "./github-url.ts"
import { ISSUE_REFERENCE, referenceNumber } from "./issue-reference.ts"

const MAX_NUMBERS = 10
const NUMBER = new RegExp(ISSUE_REFERENCE.source, "g")
const ISSUE_LINK = /https?:\/\/(?:www\.)?github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+/gi

// Comments and code are the template's text and examples, not what the author names.
const prose = (body: string) =>
  body
    .replace(/<!--[\s\S]*?(-->|$)/g, " ")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`[^`\n]*`/g, " ")

export interface BodyIssues {
  // Issue links of the pull request's own repository.
  readonly urls: ReadonlyArray<string>
  // `#N` of that repository: an issue or a pull request, which only the forge can tell.
  readonly numbers: ReadonlyArray<number>
}

// `repo` is the pull request's `owner/name`.
export const issuesNamedIn = (body: string, repo: string): BodyIssues => {
  const text = prose(body)
  const own = `https://github.com/${repo.toLowerCase()}/`
  const urls = [
    ...new Set(
      [...text.matchAll(ISSUE_LINK)].flatMap((match) => {
        const url = githubIssueUrl(match[0])
        return url !== null && url.startsWith(own) ? [url] : []
      }),
    ),
  ]
  const withoutLinks = text.replace(ISSUE_LINK, " ")
  const numbers = [
    ...new Set(
      [...withoutLinks.matchAll(NUMBER)].flatMap((match) => {
        const number = referenceNumber(match[0])
        return number === null ? [] : [number]
      }),
    ),
  ].slice(0, MAX_NUMBERS)
  return { urls, numbers }
}

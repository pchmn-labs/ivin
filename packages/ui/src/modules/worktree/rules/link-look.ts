import type { IssueAnnotationData, PrAnnotationData } from "@ivin/contracts/annotation"
import type { IconName, ReferenceCard, Tone } from "@ivin/plugin-api/ui"

export interface LinkLook {
  readonly icon: IconName
  readonly tone: Tone
  readonly label: string
}

const PULL_REQUEST: Record<NonNullable<PrAnnotationData["state"]>, LinkLook> = {
  open: { icon: "git-pull-request", tone: "hue-0", label: "Open" },
  draft: { icon: "git-pull-request-draft", tone: "muted", label: "Draft" },
  merged: { icon: "git-merge", tone: "hue-3", label: "Merged" },
  closed: { icon: "git-pull-request-closed", tone: "hue-4", label: "Closed" },
}

const ISSUE: Record<NonNullable<IssueAnnotationData["state"]>, LinkLook> = {
  open: { icon: "issue-open", tone: "hue-0", label: "Open" },
  completed: { icon: "circle-check", tone: "hue-3", label: "Closed" },
  not_planned: { icon: "issue-not-planned", tone: "muted", label: "Not planned" },
}

export const pullRequestLook = ({ state }: PrAnnotationData): LinkLook =>
  state === undefined
    ? { icon: "git-pull-request", tone: "muted", label: "Pull request" }
    : PULL_REQUEST[state]

export const issueLook = ({ state }: IssueAnnotationData): LinkLook =>
  state === undefined ? { icon: "issue-open", tone: "muted", label: "Issue" } : ISSUE[state]

export const linkNumber = (url: string) => `#${url.slice(url.lastIndexOf("/") + 1)}`

const repositoryOf = (url: string) =>
  new URL(url).pathname.slice(1).replace(/\/(?:-\/)?(?:pull|merge_requests|issues)\/\d+$/, "")

export const linkCard = (
  { url, title }: PrAnnotationData | IssueAnnotationData,
  { label }: LinkLook,
): ReferenceCard => ({
  source: `${repositoryOf(url)} · ${linkNumber(url)}`,
  state: label,
  title: title ?? url,
})

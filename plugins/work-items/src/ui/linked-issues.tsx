import { Disclosure, ReferenceLine, Text } from "@ivin/plugin-api/ui"
import { useIssueLookup } from "../hooks/use-issue-lookup.ts"
import {
  issueTileOfState,
  parseWorkItemUrl,
  type Issue,
  type NestedIssue,
} from "../rules/work-items.ts"

const numberOf = (url: string) => `#${parseWorkItemUrl(url)?.number ?? "?"}`

function LinkedIssue({
  sessionId,
  nested,
  linked,
}: {
  sessionId: string
  nested: NestedIssue
  linked: Issue | undefined
}) {
  const known = linked?.title !== undefined && linked.state !== undefined
  const found = useIssueLookup(sessionId, nested.url, !known)
  const state = linked?.state ?? found?.state
  const tile = issueTileOfState(state)
  return (
    <ReferenceLine
      icon={tile.icon}
      tone={tile.tone}
      state={tile.label}
      href={nested.url}
      label={`${nested.verb} ${numberOf(nested.url)}`}
      title={linked?.title ?? found?.title ?? numberOf(nested.url)}
    />
  )
}

// Names the issues while folded: "Closes #7, #8 · Mentions #9".
const summaryOf = (issues: ReadonlyArray<NestedIssue>) =>
  (["Closes", "Mentions"] as const)
    .map((verb) => {
      const urls = issues.filter((issue) => issue.verb === verb).map((issue) => issue.url)
      return urls.length === 0 ? null : `${verb} ${urls.map(numberOf).join(", ")}`
    })
    .filter((part) => part !== null)
    .join(" · ")

export function LinkedIssues({
  sessionId,
  issues,
  linkedIssues,
}: {
  sessionId: string
  issues: ReadonlyArray<NestedIssue>
  linkedIssues: ReadonlyArray<Issue>
}) {
  if (issues.length === 0) return null
  return (
    <Disclosure
      summary={(open) => (
        <Text size="xs" tone="muted">
          {open ? "Linked issues" : summaryOf(issues)}
        </Text>
      )}
    >
      {issues.map((nested) => (
        <LinkedIssue
          key={nested.url}
          sessionId={sessionId}
          nested={nested}
          linked={linkedIssues.find((issue) => issue.url === nested.url)}
        />
      ))}
    </Disclosure>
  )
}

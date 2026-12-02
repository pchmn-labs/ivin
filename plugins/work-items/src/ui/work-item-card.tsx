import { Fragment } from "react"
import { ErrorMessage, ListSection, Stack, type Session } from "@ivin/plugin-api/ui"
import { useWorkItems } from "../hooks/use-work-items.ts"
import { errorsOf, nestedIssuesOf, type Pr } from "../rules/work-items.ts"
import { IssueRow } from "./issue-row.tsx"
import { NestedIssueRow } from "./nested-issue-row.tsx"
import { PrRow } from "./pr-row.tsx"

export function WorkItemCard({ session }: { session: Session }) {
  const { subjectPrs, subjectIssues, relatedPrs, relatedIssues, linkedIssues } = useWorkItems(
    session.id,
  )
  const linked = new Set(linkedIssues.map((issue) => issue.url))
  const prItems = (pr: Pr, related: boolean) => (
    <Fragment key={pr.url}>
      <Stack as="li">
        <PrRow pr={pr} related={related} />
      </Stack>
      {nestedIssuesOf(pr, linked).map((nested) => (
        <Stack as="li" key={`${pr.url} ${nested.url}`}>
          <NestedIssueRow
            sessionId={session.id}
            nested={nested}
            linked={linkedIssues.find((issue) => issue.url === nested.url)}
          />
        </Stack>
      ))}
    </Fragment>
  )
  const subjects = subjectPrs.length + subjectIssues.length
  const related = relatedPrs.length + relatedIssues.length
  if (subjects + related === 0) return null
  const errors = errorsOf([...subjectPrs, ...relatedPrs]).map((message) => (
    <Stack as="li" key={message} padding={2}>
      <ErrorMessage message={message} />
    </Stack>
  ))
  return (
    <>
      {subjects > 0 && (
        <ListSection
          hideLabel
          label={
            subjects === 1 ? "Pull request or issue" : `Issues and pull requests · ${subjects}`
          }
        >
          {subjectPrs.map((pr) => prItems(pr, false))}
          {subjectIssues.map((issue) => (
            <Stack as="li" key={issue.url}>
              <IssueRow issue={issue} />
            </Stack>
          ))}
          {related === 0 && errors}
        </ListSection>
      )}
      {related > 0 && (
        <ListSection label={`Related · ${related}`}>
          {relatedPrs.map((pr) => prItems(pr, true))}
          {relatedIssues.map((issue) => (
            <Stack as="li" key={issue.url}>
              <IssueRow issue={issue} related />
            </Stack>
          ))}
          {errors}
        </ListSection>
      )}
    </>
  )
}

import { ReferenceChip, type TextReferenceProps } from "@ivin/plugin-api/ui"
import { useIssueReference } from "../hooks/use-issue-reference.ts"
import { referenceChip, referenceTarget } from "../rules/issue-reference.ts"

export function IssueReferenceChip({ text, sessionId }: TextReferenceProps) {
  const reference = useIssueReference(sessionId, referenceTarget(text))
  return reference === null ? (
    text
  ) : (
    <ReferenceChip {...referenceChip(reference, reference.otherRepository)} />
  )
}

import {
  roleOf,
  type Annotation,
  type AnnotationTarget,
  type PrAnnotationData,
  type Session,
} from "@ivin/plugin-api/server"
import { readIssueData, readPrData, strongerRelation } from "./annotation-data.ts"
import { githubIssueUrl, githubPrUrl } from "./github-url.ts"
import { isRecord } from "./is-record.ts"

// A session and its annotations of one pull request or issue.
export interface Holder {
  readonly session: Session
  readonly annotations: ReadonlyArray<Annotation>
}

export const sessionTarget = (sessionId: string): AnnotationTarget => ({
  _tag: "session",
  sessionId,
})

export const prUrlOf = (annotation: Annotation): string | null => {
  const data = readPrData(annotation.data)
  return data === null ? null : githubPrUrl(data.url)
}

export const issueUrlOf = (annotation: Annotation): string | null => {
  const data = readIssueData(annotation.data)
  return data === null ? null : githubIssueUrl(data.url)
}

export const relationHeld = (holder: Holder): PrAnnotationData["relation"] =>
  holder.annotations.reduce<PrAnnotationData["relation"]>((relation, annotation) => {
    const held = readPrData(annotation.data)?.relation
    return held === undefined ? relation : strongerRelation(relation, held)
  }, "referenced")

export const roleHeld = (holder: Holder) =>
  holder.annotations.some((annotation) => {
    const data = readPrData(annotation.data) ?? readIssueData(annotation.data)
    return data !== null && roleOf(data) === "subject"
  })
    ? ("subject" as const)
    : ("related" as const)

export const readCitation = (annotation: Annotation): number | null =>
  annotation.ns === "ivin" &&
  isRecord(annotation.data) &&
  typeof annotation.data.number === "number" &&
  Number.isInteger(annotation.data.number)
    ? annotation.data.number
    : null

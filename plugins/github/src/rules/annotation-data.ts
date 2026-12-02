import type { IssueAnnotationData, PrAnnotationData } from "@ivin/plugin-api/server"
import { isRecord } from "./is-record.ts"

const RANK: Record<PrAnnotationData["relation"], number> = {
  branch: 0,
  referenced: 1,
  reviewed: 2,
  created: 3,
}

// The relation that says the most about how the session came to the PR.
export const strongerRelation = (
  a: PrAnnotationData["relation"],
  b: PrAnnotationData["relation"],
): PrAnnotationData["relation"] => (RANK[b] > RANK[a] ? b : a)

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, item]) => [key, sorted(item)]),
        )
      : value

export const sameData = (a: unknown, b: unknown): boolean =>
  JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

export const readPrData = (data: unknown): PrAnnotationData | null =>
  isRecord(data) && typeof data.url === "string" && typeof data.relation === "string"
    ? (data as unknown as PrAnnotationData)
    : null

export const readIssueData = (data: unknown): IssueAnnotationData | null =>
  isRecord(data) && typeof data.url === "string" && typeof data.relation === "string"
    ? (data as unknown as IssueAnnotationData)
    : null

export const isClosedIssue = (state: IssueAnnotationData["state"]) =>
  state === "completed" || state === "not_planned"

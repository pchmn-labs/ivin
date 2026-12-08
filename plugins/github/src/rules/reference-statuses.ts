import type { Json } from "@ivin/plugin-api/server"
import { isRecord } from "./is-record.ts"
import { checksOf, mergeOf, reviewOf } from "./pr-status.ts"
import type { Reference, ReferenceStatus } from "./references.ts"

// GitHub gives up on a query after about 10 s: 25 pull requests with their checks take about 4.
export const STATUS_BATCH = 25

const PR_STATUS_FIELDS = `number reviewDecision mergeable mergeStateStatus
commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { nodes {
  __typename
  ... on CheckRun { name status conclusion startedAt checkSuite { workflowRun { workflow { name } } } }
  ... on StatusContext { state }
} } } } } }`

export const batches = <T>(
  items: ReadonlyArray<T>,
  size: number,
): ReadonlyArray<ReadonlyArray<T>> =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  )

// Every number is asked by name, so that several batches can run at once.
export const prStatusQuery = (numbers: ReadonlyArray<number>) =>
  `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {
${numbers.map((number) => `p${number}: pullRequest(number: ${number}) { ...status }`).join("\n")}
} }
fragment status on PullRequest { ${PR_STATUS_FIELDS} }`

// `gh pr list --json statusCheckRollup` gives a check run its workflow's name flat.
const rollupOf = (pr: Record<string, unknown>): unknown[] => {
  const commits = isRecord(pr.commits) && Array.isArray(pr.commits.nodes) ? pr.commits.nodes : []
  const last: unknown = commits.at(-1)
  const commit = isRecord(last) && isRecord(last.commit) ? last.commit : null
  const rollup =
    commit !== null && isRecord(commit.statusCheckRollup) ? commit.statusCheckRollup : null
  const contexts = rollup !== null && isRecord(rollup.contexts) ? rollup.contexts.nodes : null
  if (!Array.isArray(contexts)) return []
  return contexts.map((context: unknown) => {
    if (!isRecord(context) || !isRecord(context.checkSuite)) return context
    const { checkSuite, ...run } = context
    const workflow = isRecord(checkSuite.workflowRun) ? checkSuite.workflowRun.workflow : null
    return { ...run, workflowName: isRecord(workflow) ? workflow.name : "" }
  })
}

export interface PrStatus {
  readonly number: number
  readonly status: ReferenceStatus
}

export const readPrStatuses = (output: string): ReadonlyArray<PrStatus> => {
  let parsed: unknown
  try {
    parsed = JSON.parse(output)
  } catch {
    return []
  }
  const repository =
    isRecord(parsed) && isRecord(parsed.data) && isRecord(parsed.data.repository)
      ? parsed.data.repository
      : {}
  return Object.values(repository).flatMap((pr): ReadonlyArray<PrStatus> => {
    if (!isRecord(pr) || typeof pr.number !== "number") return []
    const review = reviewOf(pr.reviewDecision)
    const merge = mergeOf(pr.mergeable, pr.mergeStateStatus, undefined)
    return [
      {
        number: pr.number,
        status: {
          ...checksOf(rollupOf(pr)),
          ...(review !== undefined && { review }),
          ...(merge !== undefined && { merge }),
        },
      },
    ]
  })
}

export const prStatusJson = ({ number, status }: PrStatus): Json => ({
  number,
  status: JSON.parse(JSON.stringify(status)) as Json,
})

export const readStatusList = (value: unknown): ReadonlyMap<number, ReferenceStatus> =>
  new Map(
    (isRecord(value) && Array.isArray(value.statuses) ? value.statuses : []).flatMap(
      (entry: unknown): ReadonlyArray<[number, ReferenceStatus]> =>
        isRecord(entry) && typeof entry.number === "number" && isRecord(entry.status)
          ? [[entry.number, entry.status as ReferenceStatus]]
          : [],
    ),
  )

export const withStatuses = (
  references: ReadonlyArray<Reference>,
  statuses: ReadonlyMap<number, ReferenceStatus>,
): ReadonlyArray<Reference> =>
  statuses.size === 0
    ? references
    : references.map((reference) => {
        const status =
          reference.kind === "pr" && reference.state === "open"
            ? statuses.get(reference.number)
            : undefined
        return status === undefined ? reference : { ...reference, status }
      })

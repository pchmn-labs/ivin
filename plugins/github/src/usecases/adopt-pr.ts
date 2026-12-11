import type { PrAnnotationData, Session } from "@ivin/plugin-api/server"
import { strongerRelation } from "../rules/annotation-data.ts"
import { isFinished } from "../rules/pr-status.ts"
import { writePr } from "./pr-annotations.ts"
import type { GithubState } from "./state.ts"
import { watchPr } from "./watch-prs.ts"

export const adoptPr = async (
  github: GithubState,
  session: Session,
  url: string,
  relation: PrAnnotationData["relation"],
  initial: Partial<PrAnnotationData> = {},
) => {
  const fromBranch = relation === "branch" || relation === "created"
  const data = await writePr(github, session.id, url, (existing) =>
    existing === null
      ? { ...initial, url, relation, ...(fromBranch && { fromBranch }) }
      : {
          ...existing,
          ...(fromBranch && { fromBranch }),
          ...(existing.base === undefined && initial.base !== undefined && { base: initial.base }),
          ...(existing.head === undefined && initial.head !== undefined && { head: initial.head }),
          relation: strongerRelation(existing.relation, relation),
          ...(initial.role !== undefined && { role: initial.role }),
        },
  )
  if (isFinished(data.state)) github.finished.add(url)
  // `gh pr create` may push the branch itself, and a push just before it found no PR to speed up.
  else
    watchPr(
      github,
      url,
      relation === "created" ? Date.now() : github.sessionPushedAt.get(session.id),
    )
}

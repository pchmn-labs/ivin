import type { PrAnnotationData } from "@ivin/plugin-api/server"
import { readPrData, sameData } from "../rules/annotation-data.ts"
import { prUrlOf, sessionTarget, type Holder } from "../rules/holders.ts"
import type { GithubState } from "./state.ts"

// Adds the annotation only when its data changes.
export const writePr = async (
  { ctx }: GithubState,
  sessionId: string,
  url: string,
  build: (existing: PrAnnotationData | null) => PrAnnotationData,
): Promise<PrAnnotationData> => {
  const existing = (await ctx.annotations.list(sessionTarget(sessionId), "pr")).find(
    (annotation) => prUrlOf(annotation) === url,
  )
  const before = existing === undefined ? null : readPrData(existing.data)
  const data = build(before)
  if (existing === undefined || !sameData(existing.data, data)) {
    await ctx.annotations.add(sessionTarget(sessionId), { kind: "pr", data })
  }
  return data
}

export const prHolders = async ({ ctx }: GithubState, url: string): Promise<Holder[]> => {
  const holders: Holder[] = []
  for (const session of await ctx.sessions.list()) {
    const annotations = (await ctx.annotations.listAll(sessionTarget(session.id), "pr")).filter(
      (annotation) => prUrlOf(annotation) === url,
    )
    if (annotations.length > 0) holders.push({ session, annotations })
  }
  return holders
}

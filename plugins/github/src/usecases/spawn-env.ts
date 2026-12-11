import { envFor } from "./project-account.ts"
import type { GithubState } from "./state.ts"

const SPAWN_BUDGET = 1_500

// The project account's token for the agent's gh; a slow lookup gives up rather than delay the spawn.
export const spawnEnv = async (github: GithubState, sessionId: string) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const budget = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), SPAWN_BUDGET)
  })
  const env = (async () => {
    const session = await github.ctx.sessions.get(sessionId)
    return session === undefined ? undefined : envFor(github, session.projectPath)
  })().catch(() => undefined)
  const found = await Promise.race([env, budget])
  clearTimeout(timer)
  return found === undefined ? undefined : { env: found }
}

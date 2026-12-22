import { defineServer } from "@ivin/plugin-api/server"
import { createState, setAlwaysAllowed } from "./usecases/state.ts"
import { registerBrowserTools } from "./usecases/tools.ts"

export const activate = defineServer(async (ctx) => {
  const state = createState(ctx)
  let unregisterTools: (() => void) | null = null

  const syncTools = (enabled: boolean) => {
    if (enabled && unregisterTools === null) {
      unregisterTools = registerBrowserTools(state)
    } else if (!enabled && unregisterTools !== null) {
      unregisterTools()
      unregisterTools = null
    }
  }

  ctx.events.on("setting.changed", ({ key, value }) => {
    if (key === "allowedSites") setAlwaysAllowed(state, value)
    else if (key === "storagePerProject") state.storagePerProject = value === true
    else if (key === "agentTools") syncTools(value !== false)
  })

  ctx.events.on("session.deleted", ({ sessionId }) => {
    state.sessionAllowed.delete(sessionId)
  })

  const [allowedSites, storagePerProject, agentTools] = await Promise.all([
    ctx.settings.get("allowedSites"),
    ctx.settings.get("storagePerProject"),
    ctx.settings.get("agentTools"),
  ])

  setAlwaysAllowed(state, allowedSites)
  state.storagePerProject = storagePerProject === true
  syncTools(agentTools !== false)
})

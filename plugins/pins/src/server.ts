import { defineServer, type Json } from "@ivin/plugin-api/server"
import { isPinData, pinsInOrder, wholePin } from "./rules/pins.ts"

const target = (sessionId: string) => ({ _tag: "session" as const, sessionId })

const argsOf = (args: Json) => {
  const { sessionId, pins } = (args ?? {}) as { sessionId?: unknown; pins?: unknown }
  if (typeof sessionId !== "string" || !Array.isArray(pins) || !pins.every(isPinData))
    throw new Error("Expected { sessionId, pins }.")
  return { sessionId, pins }
}

export const activate = defineServer((ctx) => {
  ctx.commands.register(
    "pins.add",
    async (args) => {
      const { sessionId, pins } = argsOf(args)
      for (const data of pins) await ctx.annotations.add(target(sessionId), { kind: "pin", data })
    },
    { description: "{ sessionId, pins: [pin data] }. Pins each to the session; returns null." },
  )

  // Pins a whole message, or unpins it when it is pinned already.
  ctx.commands.register(
    "pins.toggle",
    async (args) => {
      const { sessionId, pins } = argsOf(args)
      const [data] = pins
      if (data === undefined) return
      const pinned = wholePin(
        pinsInOrder(await ctx.annotations.list(target(sessionId), "pin")),
        data.itemId,
      )
      if (pinned !== undefined) await ctx.annotations.remove(pinned.id)
      else await ctx.annotations.add(target(sessionId), { kind: "pin", data })
    },
    {
      description:
        "{ sessionId, pins: [pin data] }. Pins the first one's whole message, or unpins it; returns null.",
    },
  )

  ctx.commands.register(
    "pins.remove",
    async (args) => {
      const { id } = (args ?? {}) as { id?: unknown }
      if (typeof id !== "string") throw new Error("Expected { id }.")
      await ctx.annotations.remove(id)
    },
    { description: "{ id }. Removes the pin annotation with that id; returns null." },
  )
})

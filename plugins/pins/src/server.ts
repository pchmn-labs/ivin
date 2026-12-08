import { defineServer, type Json } from "@ivin/plugin-api/server"
import { isPinData, pinOf } from "./rules/pins.ts"

const target = (sessionId: string) => ({ _tag: "session" as const, sessionId })

const argsOf = (args: Json) => {
  const { sessionId, pins } = (args ?? {}) as { sessionId?: unknown; pins?: unknown }
  if (typeof sessionId !== "string" || !Array.isArray(pins) || !pins.every(isPinData))
    throw new Error("Expected { sessionId, pins }.")
  return { sessionId, pins }
}

export const activate = defineServer((ctx) => {
  ctx.commands.register("pins.add", async (args) => {
    const { sessionId, pins } = argsOf(args)
    for (const data of pins) await ctx.annotations.add(target(sessionId), { kind: "pin", data })
  })

  // Pins a whole message, or unpins it when it is pinned already.
  ctx.commands.register("pins.toggle", async (args) => {
    const { sessionId, pins } = argsOf(args)
    const [data] = pins
    if (data === undefined) return
    const whole = (await ctx.annotations.list(target(sessionId), "pin")).filter((annotation) => {
      const pin = pinOf(annotation)
      return pin !== null && pin.itemId === data.itemId && pin.range === undefined
    })
    if (whole.length > 0)
      for (const annotation of whole) await ctx.annotations.remove(annotation.id)
    else await ctx.annotations.add(target(sessionId), { kind: "pin", data })
  })

  ctx.commands.register("pins.remove", async (args) => {
    const { id } = (args ?? {}) as { id?: unknown }
    if (typeof id !== "string") throw new Error("Expected { id }.")
    await ctx.annotations.remove(id)
  })
})

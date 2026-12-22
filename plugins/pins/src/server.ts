import { defineServer } from "@ivin/plugin-api/server"
import { pinsInOrder, wholePin } from "./rules/pins.ts"

const target = (sessionId: string) => ({ _tag: "session" as const, sessionId })

const PINS_ARGS = {
  type: "object",
  properties: {
    sessionId: { type: "string" },
    pins: {
      type: "array",
      items: {
        type: "object",
        properties: {
          itemId: { type: "string" },
          position: { type: "number" },
          role: { enum: ["user", "assistant"] },
          at: { type: "number", description: "When the message was sent, in epoch milliseconds." },
          range: {
            type: "object",
            description: "The pinned part; absent for a whole message.",
            properties: {
              start: { type: "number" },
              end: { type: "number" },
              text: { type: "string" },
            },
            required: ["start", "end", "text"],
          },
          excerpt: { type: "string", description: "The message's start, for a whole message." },
        },
        required: ["itemId", "position", "role", "at"],
      },
    },
  },
  required: ["sessionId", "pins"],
}

export const activate = defineServer((ctx) => {
  ctx.methods.register<"pins.add">(
    "add",
    { description: "Pins each to the session; returns null.", args: PINS_ARGS },
    async ({ sessionId, pins }) => {
      for (const data of pins) await ctx.annotations.add(target(sessionId), { kind: "pin", data })
    },
  )

  ctx.methods.register<"pins.toggle">(
    "toggle",
    {
      description: "Pins the first one's whole message, or unpins it; returns null.",
      args: PINS_ARGS,
    },
    async ({ sessionId, pins }) => {
      const [data] = pins
      if (data === undefined) return
      const pinned = wholePin(
        pinsInOrder(await ctx.annotations.list(target(sessionId), "pin")),
        data.itemId,
      )
      if (pinned !== undefined) await ctx.annotations.remove(pinned.id)
      else await ctx.annotations.add(target(sessionId), { kind: "pin", data })
    },
  )

  ctx.methods.register<"pins.remove">(
    "remove",
    {
      description: "Removes the pin annotation with that id; returns null.",
      args: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    },
    ({ id }) => ctx.annotations.remove(id),
  )
})

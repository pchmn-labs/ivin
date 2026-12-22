import { useEffect } from "react"
import {
  useCallMethod,
  useJumpToItem,
  type MethodParameters,
  type PluginMethods,
  type TextRange,
} from "@ivin/plugin-api/ui"
import type { Pin } from "../rules/pins.ts"

type PinMethod = Extract<keyof PluginMethods, `pins.${string}`>

export interface Acts {
  readonly run: <K extends PinMethod>(method: K, ...args: MethodParameters<K>) => Promise<void>
  readonly jump: (sessionId: string, pin: Pin) => Promise<string | undefined>
}

// A transcript action runs outside React, so it reaches the host's acts through the window's overlay, mounted while a project is open.
let current: Acts | null = null
const lastJumped = new Map<string, string>()

export const currentActs = (): Acts => {
  if (current === null) throw new Error("The pins plugin's overlay is not mounted.")
  return current
}

export const lastJumpedPin = (sessionId: string) => lastJumped.get(sessionId)

export const useProvideActs = () => {
  const call = useCallMethod()
  const jumpToItem = useJumpToItem()
  useEffect(() => {
    current = {
      run: async (method, ...args) => {
        const result = await call(method, ...args)
        if ("failure" in result) throw new Error(result.failure)
      },
      jump: async (sessionId, pin) => {
        lastJumped.set(sessionId, pin.id)
        const light: "message" | TextRange = pin.range ?? "message"
        return (await jumpToItem(sessionId, pin.itemId, { light }))?.text
      },
    }
  })
}

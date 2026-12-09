import { RegistryContext } from "@effect/atom-react"
import { useContext, useLayoutEffect, useRef } from "react"
import type { CommandChoices } from "@ivin/plugin-api/ui"
import { addCommandHandler } from "../atoms/run-command.ts"

export function useCommandHandler(
  commandId: string,
  run: () => unknown,
  enabled = true,
  choices?: () => CommandChoices | null,
) {
  const registry = useContext(RegistryContext)
  const latest = useRef({ run, choices })
  // Layout effects: a key right after a commit must not run the previous render's handler.
  useLayoutEffect(() => {
    latest.current = { run, choices }
  })
  const hasChoices = choices !== undefined
  useLayoutEffect(() => {
    if (!enabled) return
    return addCommandHandler(
      registry,
      commandId,
      () => latest.current.run(),
      null,
      hasChoices ? () => latest.current.choices?.() ?? null : undefined,
    )
  }, [registry, commandId, enabled, hasChoices])
}

export function useCommandHandlers(
  handlers: Readonly<Record<string, () => unknown>>,
  enabled = true,
) {
  const registry = useContext(RegistryContext)
  const latest = useRef(handlers)
  // Layout effects: a key right after a commit must not run the previous render's handler.
  useLayoutEffect(() => {
    latest.current = handlers
  })
  // A string, so the same ids from a new object keep the handlers registered.
  const ids = Object.keys(handlers).join("\n")
  useLayoutEffect(() => {
    if (!enabled) return
    const removes = ids
      .split("\n")
      .map((id) => addCommandHandler(registry, id, () => latest.current[id]?.(), null))
    return () => removes.forEach((remove) => remove())
  }, [registry, ids, enabled])
}

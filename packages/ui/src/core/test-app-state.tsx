import { RegistryContext } from "@effect/atom-react"
import type { Atom, AtomRegistry } from "effect/reactivity"
import { useContext, useEffect } from "react"
import { expect, vi } from "vitest"
import { isMac } from "../modules/keybinding/adapters/platform.ts"
import { keybindingsOf } from "../modules/keybinding/atoms/keybindings.ts"
import { openSessionsAtom } from "../modules/session/atoms/open-sessions.ts"

let rendered: AtomRegistry.AtomRegistry | null = null

// Rendered inside the test's `RegistryProvider`, for the waits below.
export function AppState() {
  const registry = useContext(RegistryContext)
  useEffect(() => {
    rendered = registry
    return () => {
      rendered = null
    }
  }, [registry])
  return null
}

const until = async <A,>(atom: Atom.Atom<A>, check: (value: A) => void) => {
  await vi.waitFor(() => expect(rendered).not.toBeNull())
  const registry = rendered!
  // Mounted, so a feed no component reads yet still runs.
  const unmount = registry.mount(atom)
  try {
    await vi.waitFor(() => check(registry.get(atom)))
  } finally {
    unmount()
  }
}

export const untilOpenSessions = (count: number) =>
  until(openSessionsAtom, (sessions) => expect(sessions).toHaveLength(count))

export const untilKeybindings = (check: (commands: ReadonlyArray<string>) => void) =>
  until(keybindingsOf(isMac()), (keybindings) => check(keybindings.map((k) => k.command)))

export const untilKeybinding = (written: string, command: string) =>
  until(keybindingsOf(isMac()), (keybindings) =>
    expect(keybindings).toContainEqual(expect.objectContaining({ written, command })),
  )

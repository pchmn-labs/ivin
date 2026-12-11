import { useEffect, useRef } from "react"
import type { PressedKey } from "../rules/key.ts"
import { isModifierKey } from "../rules/keybindings-section.ts"

const pressedOf = (event: KeyboardEvent): PressedKey => ({
  key: event.key,
  code: event.code,
  metaKey: event.metaKey,
  ctrlKey: event.ctrlKey,
  altKey: event.altKey,
  shiftKey: event.shiftKey,
})

const holdsModifier = (event: KeyboardEvent) =>
  event.metaKey || event.ctrlKey || event.altKey || event.shiftKey

// While active, every key goes here and to nothing else, so recording a key never runs its command.
// The held keys show as they change, and are taken once every key is released; Escape alone cancels.
export function useKeyRecorder(
  active: boolean,
  handlers: {
    readonly onHeld: (held: PressedKey | null) => void
    readonly onRecord: (pressed: PressedKey) => void
    readonly onCancel: () => void
  },
) {
  const latest = useRef(handlers)
  latest.current = handlers
  useEffect(() => {
    if (!active) return
    let pending: PressedKey | null = null
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.key === "Escape" && !holdsModifier(event)) return latest.current.onCancel()
      if (!isModifierKey(event.key)) pending = pressedOf(event)
      latest.current.onHeld(pending ?? pressedOf(event))
    }
    const onKeyUp = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (holdsModifier(event)) {
        if (pending === null) latest.current.onHeld(pressedOf(event))
        return
      }
      if (pending === null) latest.current.onHeld(null)
      else latest.current.onRecord(pending)
    }
    // The keyups of a key held while the window lost focus never arrive.
    const onBlur = () => latest.current.onCancel()
    window.addEventListener("keydown", onKeyDown, { capture: true })
    window.addEventListener("keyup", onKeyUp, { capture: true })
    window.addEventListener("blur", onBlur)
    window.addEventListener("pointerdown", onBlur, { capture: true })
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true })
      window.removeEventListener("keyup", onKeyUp, { capture: true })
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("pointerdown", onBlur, { capture: true })
    }
  }, [active])
}

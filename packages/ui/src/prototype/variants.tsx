import { useEffect, useRef, useState } from "react"
import { Glyph, PinList, usePins } from "./pins.tsx"
import { StageWithPins, useStage, type Variant } from "./stage.tsx"

function useDismiss(open: boolean, close: () => void) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close()
    }
    document.addEventListener("pointerdown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open, close])
  return root
}

function PinsButton() {
  const { pins } = usePins()
  const { holdSide } = useStage()
  const [open, setOpen] = useState(false)
  const close = () => {
    setOpen(false)
    holdSide(false)
  }
  const root = useDismiss(open, close)
  return (
    <div ref={root} className="proto-pinsbutton">
      <button
        type="button"
        className="proto-ghost proto-side__button"
        title={`Pins · ${pins.length}`}
        aria-label={`Pins · ${pins.length}`}
        aria-pressed={open}
        onClick={() => {
          if (open) close()
          else {
            setOpen(true)
            holdSide(true)
          }
        }}
      >
        <Glyph icon="pushPin" />
        {pins.length > 0 && <span className="proto-pinsbutton__count">{pins.length}</span>}
      </button>
      {open && (
        <div className="proto-card proto-card--list proto-pinsbutton__card">
          <div className="proto-card__label">Pins · {pins.length}</div>
          <PinList onPick={close} />
        </div>
      )}
    </div>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  {
    name: "Dans le flux",
    slug: "tint",
    pinMark: "tint",
    actions: "inline",
    SideButtons: PinsButton,
  },
  {
    name: "Flottante actuelle",
    slug: "tint",
    pinMark: "tint",
    actions: "floating-current",
    SideButtons: PinsButton,
  },
  {
    name: "Flottante",
    slug: "tint",
    pinMark: "tint",
    actions: "floating",
    SideButtons: PinsButton,
  },
]

export { StageWithPins as Stage }

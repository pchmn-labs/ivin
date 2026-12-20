import { useLayoutEffect, useRef, type ReactNode } from "react"
import { ResizeHandle } from "../resize-handle/resize-handle.tsx"
import "./split.css"

export interface SplitProps {
  // `row`: side by side, the first pane resized by its right edge; `column`: stacked, the second pane by its top edge.
  readonly direction: "row" | "column"
  readonly label: string
  // Where the size the user drags to is kept across launches.
  readonly name: string
  readonly defaultSize: number
  readonly min: number
  readonly max: number
  readonly first: ReactNode
  readonly second: ReactNode
}

export function Split({
  direction,
  label,
  name,
  defaultSize,
  min,
  max,
  first,
  second,
}: SplitProps) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    root.current?.style.setProperty("--iv-split-default", `${defaultSize}px`)
  }, [defaultSize])
  const handle = (
    <ResizeHandle
      label={label}
      edge={direction === "row" ? "right" : "top"}
      property="--iv-split-size"
      name={name}
      min={min}
      max={() => max}
    />
  )
  return (
    <div ref={root} className="iv-split" data-direction={direction}>
      <div className="iv-split__pane" data-sized={direction === "row" ? "" : undefined}>
        {first}
        {direction === "row" && handle}
      </div>
      <div className="iv-split__pane" data-sized={direction === "column" ? "" : undefined}>
        {direction === "column" && handle}
        {second}
      </div>
    </div>
  )
}

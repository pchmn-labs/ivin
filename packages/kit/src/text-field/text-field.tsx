import type { ComponentProps, ReactNode } from "react"
import "./text-field.css"

export type FieldSize = "xs" | "sm" | "md"

interface FieldBase {
  readonly label: string
  readonly showLabel?: boolean
  readonly size?: FieldSize
  // Places the field (width, margins); its look stays the field's own.
  readonly className?: string
}

export interface TextFieldProps
  extends FieldBase, Omit<ComponentProps<"input">, "className" | "size" | "type" | "aria-label"> {}

export interface TextAreaProps
  extends FieldBase, Omit<ComponentProps<"textarea">, "className" | "aria-label"> {}

const fieldClass = (kind: "input" | "area", size: FieldSize, className?: string) =>
  ["iv-field", `iv-field--${kind}`, `iv-field--${size}`, className].filter(Boolean).join(" ")

export function TextField({ label, showLabel, size = "md", className, ...rest }: TextFieldProps) {
  const input = (
    <input
      autoComplete="off"
      {...rest}
      className={fieldClass("input", size, className)}
      type="text"
      aria-label={showLabel === true ? undefined : label}
    />
  )
  return showLabel === true ? <Labelled label={label}>{input}</Labelled> : input
}

export function TextArea({
  label,
  showLabel,
  size = "md",
  className,
  rows = 1,
  ...rest
}: TextAreaProps) {
  const area = (
    <textarea
      {...rest}
      className={fieldClass("area", size, className)}
      rows={rows}
      aria-label={showLabel === true ? undefined : label}
    />
  )
  return showLabel === true ? <Labelled label={label}>{area}</Labelled> : area
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="iv-field-label">
      <span className="iv-field-label__text">{label}</span>
      {children}
    </label>
  )
}

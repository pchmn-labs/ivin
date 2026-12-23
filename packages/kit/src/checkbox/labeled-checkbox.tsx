import { useId } from "react"
import { Checkbox, type CheckboxProps } from "./checkbox.tsx"

export interface LabeledCheckboxProps extends Pick<CheckboxProps, "checked" | "onChange"> {
  readonly label: string
}

export function LabeledCheckbox({ label, checked, onChange }: LabeledCheckboxProps) {
  const textId = useId()
  return (
    <label className="iv-checkbox-row">
      <Checkbox labelledBy={textId} checked={checked} onChange={onChange} />
      <span id={textId}>{label}</span>
    </label>
  )
}

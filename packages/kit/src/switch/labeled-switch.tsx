import type { SwitchProps } from "../types.ts"
import { Switch } from "./switch.tsx"

export function LabeledSwitch({ label, checked, onChange }: SwitchProps) {
  return (
    <label className="iv-switch-row">
      <Switch label={label} checked={checked} onChange={onChange} />
      <span aria-hidden>{label}</span>
    </label>
  )
}

import type { SwitchProps } from "@ivin/plugin-api/ui"
import { Switch } from "./switch.tsx"

export function LabeledSwitch({ label, checked, onChange }: SwitchProps) {
  return (
    <label className="iv-switch-row">
      <Switch label={label} checked={checked} onChange={onChange} />
      <span aria-hidden>{label}</span>
    </label>
  )
}

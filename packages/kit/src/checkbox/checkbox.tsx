import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox"
import { Icon } from "../icon/icon.tsx"
import "./checkbox.css"

export interface CheckboxProps {
  // The id of the text that names it.
  readonly labelledBy: string
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
  // Cannot be changed, yet takes the focus, so a list's keys still reach its row.
  readonly locked?: boolean
  readonly tabIndex?: number
  readonly onFocus?: () => void
}

export function Checkbox({
  labelledBy,
  checked,
  onChange,
  locked = false,
  tabIndex = 0,
  onFocus,
}: CheckboxProps) {
  return (
    <BaseCheckbox.Root
      className="iv-checkbox"
      aria-labelledby={labelledBy}
      aria-disabled={locked || undefined}
      checked={checked}
      readOnly={locked}
      tabIndex={tabIndex}
      onCheckedChange={(next) => onChange(next)}
      {...(onFocus !== undefined && { onFocus })}
    >
      <BaseCheckbox.Indicator className="iv-checkbox__mark">
        <Icon name="check" size={12} />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  )
}

import { lazy, type ReactNode } from "react"
import { Icon } from "../icon/icon.tsx"
import { LazyPopup } from "../lazy-popup/lazy-popup.tsx"
import "./select.css"

export interface SelectProps {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly options: ReadonlyArray<{ value: string; label: string; icon?: ReactNode }>
  readonly disabled?: boolean
  readonly "data-testid"?: string
  readonly "aria-describedby"?: string
}

const loadSelectPopup = () => import("./select-popup.tsx")
const SelectPopup = lazy(() => loadSelectPopup().then((m) => ({ default: m.SelectPopup })))

export function Select(props: SelectProps) {
  const current = props.options.find((option) => option.value === props.value)
  const trigger = (
    <button
      type="button"
      className="iv-select"
      aria-label={props.label}
      aria-describedby={props["aria-describedby"]}
      data-testid={props["data-testid"]}
      disabled={props.disabled}
    >
      {current?.icon}
      <span className="iv-select__value">{current?.label ?? props.value}</span>
      <span className="iv-select__chevron">
        <Icon name="chevron-down" size={12} />
      </span>
    </button>
  )
  return (
    <LazyPopup
      trigger={trigger}
      disabled={props.disabled}
      preload={loadSelectPopup}
      haspopup="listbox"
      role="combobox"
    >
      {(openedBy) => <SelectPopup {...props} trigger={trigger} openedBy={openedBy} />}
    </LazyPopup>
  )
}

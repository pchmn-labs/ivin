import { Select as BaseSelect } from "@base-ui/react/select"
import { useEffect, useRef, type ReactElement } from "react"
import { Icon } from "../icon/icon.tsx"
import type { OpenedBy } from "../lazy-popup/lazy-popup.tsx"
import "../menu/menu.css"
import type { SelectProps } from "./select.tsx"

export function SelectPopup({
  value,
  onChange,
  options,
  disabled,
  trigger,
  openedBy,
}: SelectProps & { trigger: ReactElement; openedBy: OpenedBy | undefined }) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (openedBy !== "keyboard") return
    triggerRef.current?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    )
  }, [openedBy])
  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next)
      }}
      items={options}
      disabled={disabled}
      defaultOpen={openedBy === "pointer"}
    >
      <BaseSelect.Trigger ref={triggerRef} render={trigger} />
      <BaseSelect.Portal>
        <BaseSelect.Positioner align="start" sideOffset={4} alignItemWithTrigger={false}>
          <BaseSelect.Popup className="iv-menu">
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  label={option.label}
                  className="iv-menu__item"
                >
                  <BaseSelect.ItemText className="iv-menu__label">
                    {option.label}
                  </BaseSelect.ItemText>
                  <span className="iv-menu__check">
                    <BaseSelect.ItemIndicator>
                      <Icon name="check" size={14} />
                    </BaseSelect.ItemIndicator>
                  </span>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  )
}

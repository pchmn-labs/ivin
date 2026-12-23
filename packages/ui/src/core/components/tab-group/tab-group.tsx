import { Icon, IconButton, Menu, Tooltip, type CoreMenuItem } from "@ivin/kit"
import type { HTMLAttributes, ReactNode, Ref } from "react"
import "./tab-group.css"

// The rest goes on the frame, which a context menu wraps.
interface GroupNameProps<E> extends Omit<HTMLAttributes<E>, "className"> {
  readonly ref?: Ref<E>
  readonly name: string
  readonly folded: boolean
  readonly onFold: (folded: boolean) => void
  readonly button: Ref<HTMLButtonElement>
  // Stands in for the name while it is typed.
  readonly field: ReactNode
}

// In the tab bar.
export function TabGroupName({
  name,
  folded,
  onFold,
  button,
  field,
  ...frame
}: GroupNameProps<HTMLSpanElement>) {
  return (
    <span {...frame} className="iv-tab-group__name" data-renaming={field !== null || undefined}>
      {field ?? (
        <Tooltip content={name}>
          <button
            ref={button}
            type="button"
            className="iv-tab-group__button"
            aria-expanded={!folded}
            onClick={() => onFold(!folded)}
          >
            <span className="iv-tab-group__text">{name}</span>
          </button>
        </Tooltip>
      )}
    </span>
  )
}

// In a list, above the group's rows; `end` follows the name, such as its count.
export function TabGroupHeading({
  name,
  folded,
  onFold,
  button,
  field,
  end,
  selected,
  menu,
  ...frame
}: GroupNameProps<HTMLDivElement> & {
  readonly end: ReactNode
  readonly selected: boolean
  readonly menu: ReadonlyArray<CoreMenuItem>
}) {
  return (
    <div
      {...frame}
      className="iv-tab-group__heading"
      data-testid="tab-group-heading"
      data-selected={selected || undefined}
    >
      {field ?? (
        <Tooltip content={name} side="right">
          <button
            ref={button}
            type="button"
            className="iv-tab-group__button"
            aria-expanded={!folded}
            onClick={() => onFold(!folded)}
          >
            <span className="iv-tab-group__caret" aria-hidden>
              <Icon name="chevron-right" size={12} />
            </span>
            <span className="iv-tab-group__label">
              <span className="iv-tab-group__text">{name}</span>
            </span>
            {end}
          </button>
        </Tooltip>
      )}
      {field === null && (
        <span className="iv-tab-group__actions">
          <Menu
            align="end"
            trigger={<IconButton icon="ellipsis" label="Group actions" size="sm" />}
            items={menu}
          />
        </span>
      )}
    </div>
  )
}

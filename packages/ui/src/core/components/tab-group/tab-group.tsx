import { Icon, IconButton, Menu, Tooltip, type CoreMenuItem } from "@ivin/kit"
import {
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from "react"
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

// Reports whether the name is wider than its place.
function NameText({ name, onCut }: { name: string; onCut: (cut: boolean) => void }) {
  const text = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const element = text.current!
    const observer = new ResizeObserver(() => onCut(element.scrollWidth > element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [name, onCut])
  return (
    <span ref={text} className="iv-tab-group__text">
      {name}
    </span>
  )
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
  const [cut, setCut] = useState(false)
  return (
    <span {...frame} className="iv-tab-group__name" data-renaming={field !== null || undefined}>
      {field ?? (
        <Tooltip content={name} disabled={!cut}>
          <button
            ref={button}
            type="button"
            className="iv-tab-group__button"
            aria-expanded={!folded}
            onClick={() => onFold(!folded)}
          >
            <NameText name={name} onCut={setCut} />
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
  const [cut, setCut] = useState(false)
  return (
    <div
      {...frame}
      className="iv-tab-group__heading"
      data-testid="tab-group-heading"
      data-folded={folded || undefined}
      data-selected={selected || undefined}
    >
      {field ?? (
        <Tooltip content={name} side="right" disabled={!cut}>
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
              <NameText name={name} onCut={setCut} />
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

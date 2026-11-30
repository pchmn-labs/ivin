import type { ConfirmationList } from "../rules/session-confirmation.ts"
import "./confirmation-lists.css"

export function ConfirmationLists({ lists }: { lists: ReadonlyArray<ConfirmationList> }) {
  if (lists.length === 0) return null
  return (
    <div className="iv-confirmation-lists">
      {lists.map((list, index) => (
        <div key={index} className="iv-confirmation-lists__list">
          {list.label !== null && <p className="iv-confirmation-lists__label">{list.label}</p>}
          <ul
            className="iv-confirmation-lists__items"
            data-files={list.files || undefined}
            data-marked={list.files || list.label !== null || undefined}
          >
            {list.items.map((item, itemIndex) => (
              <li key={`${itemIndex}:${item}`} className="iv-confirmation-lists__item">
                {item}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

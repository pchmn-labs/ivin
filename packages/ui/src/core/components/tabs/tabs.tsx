import { Tabs as BaseTabs } from "@base-ui/react/tabs"
import type { ReactNode } from "react"
import { Icon, isIconName, type IconName } from "../icon/icon.tsx"
import { Tooltip } from "../tooltip/tooltip.tsx"
import "./tabs.css"

export interface TabsProps {
  readonly tabs: ReadonlyArray<{
    value: string
    label: string
    icon?: IconName
    // After the label, in faint tabular figures, such as a count; on the icon's corner for an icon tab.
    badge?: ReactNode
    // An icon tab's tooltip, in place of its label.
    tooltip?: string
  }>
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly children?: ReactNode
  readonly "aria-label": string
  // Icon tabs show only their icon, and their label in a tooltip and as their name.
  readonly variant?: "text" | "icon"
  // In the tabs' row, before and after the tabs.
  readonly start?: ReactNode
  readonly end?: ReactNode
  readonly "data-testid"?: string
  readonly className?: string
}

export function Tabs({
  tabs,
  value,
  onValueChange,
  children,
  "aria-label": ariaLabel,
  variant = "text",
  start,
  end,
  "data-testid": testId,
  className,
}: TabsProps) {
  return (
    <BaseTabs.Root
      className={className === undefined ? "iv-tabs" : `iv-tabs ${className}`}
      value={value}
      onValueChange={(next) => onValueChange(String(next))}
    >
      <div className="iv-tabs__row" data-variant={variant} data-testid={testId}>
        {start}
        <BaseTabs.List className="iv-tabs__list" aria-label={ariaLabel} activateOnFocus>
          {tabs.map((tab) =>
            variant === "icon" ? (
              <Tooltip key={tab.value} content={tab.tooltip ?? tab.label}>
                <BaseTabs.Tab value={tab.value} className="iv-tabs__tab iv-tabs__tab--icon">
                  {/* A plugin's untyped name would otherwise throw in the host's tree. */}
                  <Icon
                    name={
                      tab.icon !== undefined && isIconName(tab.icon) ? tab.icon : "puzzle-piece"
                    }
                    size={16}
                  />
                  {/* In the content rather than aria-label, so the badge stays in the tab's name. */}
                  <span className="iv-visually-hidden">{tab.label}</span>
                  {tab.badge === undefined ? null : (
                    <span className="iv-tabs__corner">{tab.badge}</span>
                  )}
                </BaseTabs.Tab>
              </Tooltip>
            ) : (
              <BaseTabs.Tab key={tab.value} value={tab.value} className="iv-tabs__tab">
                <span className="iv-tabs__name">
                  {tab.icon === undefined ? null : <Icon name={tab.icon} size={14} />}
                  {tab.label}
                </span>
                {tab.badge === undefined ? null : (
                  <span className="iv-tabs__badge">{tab.badge}</span>
                )}
              </BaseTabs.Tab>
            ),
          )}
        </BaseTabs.List>
        {end}
      </div>
      {children === undefined ? null : (
        <BaseTabs.Panel value={value} className="iv-tabs__panel">
          {children}
        </BaseTabs.Panel>
      )}
    </BaseTabs.Root>
  )
}

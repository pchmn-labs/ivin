import type { SettingListProps, SettingRowProps } from "@ivin/plugin-api/ui"
import { LoadingRows } from "../../../core/components/loading-rows/loading-rows.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import "./settings-page.css"

export type { SettingRowProps }

export function SettingRow({
  title,
  description,
  descriptionId,
  control,
  below,
  nested,
}: SettingRowProps & { readonly descriptionId?: string; readonly nested?: boolean | undefined }) {
  return (
    <li className="iv-settings-page__setting" data-nested={nested || undefined}>
      <div className="iv-settings-page__setting-text">
        <Text weight="medium">{title}</Text>
        {description === undefined ? null : (
          <div id={descriptionId}>
            <Text size="sm" tone="muted">
              {description}
            </Text>
          </div>
        )}
        {below}
      </div>
      {control}
    </li>
  )
}

export function SettingList({ loading, children }: SettingListProps) {
  return (
    <ul className="iv-settings-page__list">
      {loading === undefined ? (
        children
      ) : (
        <li className="iv-settings-page__setting">
          <LoadingRows label={loading} />
        </li>
      )}
    </ul>
  )
}

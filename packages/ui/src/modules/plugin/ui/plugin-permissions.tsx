import { Text } from "../../../core/components/text/text.tsx"
import type { PermissionWords } from "../rules/permission-words.ts"
import "./plugin-review.css"

export function PluginPermissions({ permissions }: { permissions: PermissionWords }) {
  return (
    <section className="iv-plugin-review__section">
      <Text size="xs" tone="faint" weight="medium">
        What it can do
      </Text>
      <Text size="xs" tone="muted">
        {permissions.reach}
      </Text>
      {permissions.declared.length === 0 ? (
        <Text size="xs" tone="muted">
          Declares no permission
        </Text>
      ) : (
        <ul className="iv-plugin-review__permissions">
          {permissions.declared.map((line) => (
            <li key={line}>
              <Text size="xs" tone="muted">
                {line}
              </Text>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

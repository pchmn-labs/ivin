import type { MethodDescriptions, PluginPermissions as Permissions } from "@ivin/contracts/plugin"
import { Text } from "../../../core/components/text/text.tsx"
import { declaredPermissions } from "../rules/declared-permissions.ts"
import "./plugin-review.css"

export function PluginPermissions({
  permissions,
  methodDescriptions,
  hasServer,
}: {
  permissions: Permissions
  methodDescriptions: MethodDescriptions | undefined
  hasServer: boolean
}) {
  const declared = declaredPermissions(permissions, methodDescriptions)
  return (
    <section className="iv-plugin-review__section">
      <Text size="xs" tone="faint" weight="medium">
        Permissions
      </Text>
      {declared.length === 0 ? (
        <Text size="xs" tone="muted">
          Declares no permission
        </Text>
      ) : (
        <ul className="iv-plugin-review__permissions">
          {declared.map(({ key, values }) => (
            <li key={`${key} ${values}`}>
              <span className="iv-plugin-review__permission-key">{key}</span>
              <span>{values}</span>
            </li>
          ))}
        </ul>
      )}
      {hasServer && (
        <Text size="xs" tone="muted">
          Its server half runs Node code with your rights, which these permissions do not limit.
        </Text>
      )}
    </section>
  )
}

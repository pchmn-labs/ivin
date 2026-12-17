import {
  ActionSheet,
  Button,
  ErrorMessage,
  Stack,
  Text,
  useTrustMiniApp,
  useTrustProjectFully,
  type ActionFailure,
  type MiniApp,
} from "@ivin/plugin-api/ui"
import { useState } from "react"
import { permissionWords } from "../rules/permission-words.ts"
import { FULL_TRUST_WARNING, trustTitle } from "../rules/trust-copy.ts"

export function TrustSheet({ app, project }: { app: MiniApp; project: string }) {
  const trust = useTrustMiniApp()
  const trustProject = useTrustProjectFully()
  const [failure, setFailure] = useState<ActionFailure | null>(null)
  const [busy, setBusy] = useState(false)
  const offersFullTrust = project !== "" && !app.permissionsChanged
  const run = async (act: () => Promise<ActionFailure | undefined>) => {
    setBusy(true)
    setFailure((await act()) ?? null)
    setBusy(false)
  }
  const trustThis = () => run(() => trust(app.id, app.hash))
  const trustAll = () =>
    run(async () => (await trust(app.id, app.hash)) ?? (await trustProject(project)))
  return (
    <ActionSheet
      tone="attention"
      icon="triangle-alert"
      title={trustTitle(app.name, app.trust === "changed" ? "changed" : "new")}
      {...(offersFullTrust && { hint: `“Trust all changes”: ${FULL_TRUST_WARNING}` })}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={() => void trustThis()}>
            Trust this version
          </Button>
          {offersFullTrust && (
            <Button variant="primary" disabled={busy} onClick={() => void trustAll()}>
              Trust all changes
            </Button>
          )}
        </>
      }
    >
      <Stack gap={3}>
        <Text size="sm" tone="muted">
          {app.trust === "changed"
            ? "Its files changed since you trusted it. Until you trust this version, ivin does not run it."
            : "This project ships a mini-app. ivin runs its process on your machine."}
        </Text>
        {app.permissionsChanged && app.trust === "changed" && (
          <Text size="sm" tone="muted">
            Its declared permissions changed, so full trust does not cover it: only you can trust
            this version.
          </Text>
        )}
        <Stack gap={1}>
          <Text size="xs" tone="faint" weight="medium">
            It may ask ivin to
          </Text>
          {app.permissions.length === 0 ? (
            <Text size="sm" tone="muted">
              Nothing: it declares no permission.
            </Text>
          ) : (
            <Stack as="ul" gap={1}>
              {app.permissions.map((permission) => (
                <Stack
                  key={permission}
                  as="li"
                  direction="row"
                  gap={3}
                  align="baseline"
                  justify="between"
                >
                  <Text size="sm">{permissionWords(permission)}</Text>
                  <Text size="xs" tone="faint" mono>
                    {permission}
                  </Text>
                </Stack>
              ))}
            </Stack>
          )}
        </Stack>
        <Text size="sm" tone="muted">
          Its process reads your files and the network like any program, whatever it declares.
        </Text>
        {failure !== null && <ErrorMessage message={failure.text} />}
      </Stack>
    </ActionSheet>
  )
}

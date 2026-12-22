import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { ExternalPlugin, PluginStatus } from "@ivin/contracts/plugin"
import { Button, Dialog, ErrorMessage } from "@ivin/kit"
import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useState, type ReactNode } from "react"
import { Text } from "../../../core/components/text/text.tsx"
import { uninstallExternalPluginOf, updateExternalPluginOf } from "../atoms/external-plugins.ts"
import { justInstalledAtom } from "../atoms/install-plugin.ts"
import { useTrustExternalPlugin } from "../hooks/use-trust-external-plugin.ts"
import { externalSourceText } from "../rules/external-source.ts"
import { updateFailure } from "../rules/install-failure.ts"
import { InstallFailureLines } from "./install-failure-lines.tsx"
import { WaitingPluginCard } from "./waiting-plugin-card.tsx"

const UPDATE_TEXT = {
  updated: "Update",
  unchanged: "Up to date",
  pinned: "Installed at a commit, nothing to update",
}

function UninstallButton({ id, name }: { id: string; name: string }) {
  const [asking, setAsking] = useState(false)
  const uninstall = useAtomSet(uninstallExternalPluginOf(id))
  const { waiting } = useAtomValue(uninstallExternalPluginOf(id))
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Uninstall ${name}…`}
        disabled={waiting}
        onClick={() => setAsking(true)}
      >
        {waiting ? "Uninstalling…" : "Uninstall…"}
      </Button>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={`Uninstall “${name}”?`}
        description="ivin deletes its files. You can install it again from its repository."
        actions={
          <>
            <Button onClick={() => setAsking(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                setAsking(false)
                uninstall()
              }}
            >
              Uninstall
            </Button>
          </>
        }
      />
    </>
  )
}

function UninstallFailure({ id, name }: { id: string; name: string }) {
  const result = useAtomValue(uninstallExternalPluginOf(id))
  const uninstall = useAtomSet(uninstallExternalPluginOf(id))
  return AsyncResult.isFailure(result) && !result.waiting ? (
    <ErrorMessage message={`ivin could not uninstall “${name}”.`} onRetry={() => uninstall()} />
  ) : null
}

function ExternalActions({
  id,
  name,
  children,
}: {
  id: string
  name: string
  children: ReactNode
}) {
  const result = useAtomValue(updateExternalPluginOf(id))
  const callUpdate = useAtomSet(updateExternalPluginOf(id))
  // An outcome from before the line was folded is no longer news.
  const [asked, setAsked] = useState(false)
  const update = () => {
    setAsked(true)
    callUpdate()
  }
  return (
    <>
      <div className="iv-installed__actions">
        {children}
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Update ${name}`}
          disabled={result.waiting}
          onClick={() => update()}
        >
          {result.waiting
            ? "Updating…"
            : UPDATE_TEXT[asked && AsyncResult.isSuccess(result) ? result.value : "updated"]}
        </Button>
        <UninstallButton id={id} name={name} />
      </div>
      {AsyncResult.isFailure(result) && !result.waiting && (
        <InstallFailureLines
          failure={updateFailure(Cause.squash(result.cause), name)}
          onRetry={() => update()}
        />
      )}
      <UninstallFailure id={id} name={name} />
    </>
  )
}

export function UninstallExternalPlugin({ id, name }: { id: string; name: string }) {
  return (
    <>
      <div className="iv-installed__actions">
        <UninstallButton id={id} name={name} />
      </div>
      <UninstallFailure id={id} name={name} />
    </>
  )
}

// A plugin's buttons, followed for an external one by Update and Uninstall.
export function ExternalPluginActions({
  status: { id, name, source },
  children,
}: {
  status: PluginStatus
  children: ReactNode
}) {
  return source === "external" ? (
    <ExternalActions id={id} name={name}>
      {children}
    </ExternalActions>
  ) : (
    <div className="iv-installed__actions">{children}</div>
  )
}

export function WaitingExternalPlugin({ plugin }: { plugin: ExternalPlugin }) {
  const { id, name, state, source } = plugin
  const own = useTrustExternalPlugin(plugin)
  const [justInstalled, setJustInstalled] = useAtom(justInstalledAtom)
  const takesFocus = justInstalled === id
  // Once only: coming back to the page must not move the focus again.
  useEffect(() => {
    if (takesFocus) setJustInstalled(null)
  }, [takesFocus, setJustInstalled])
  return (
    <WaitingPluginCard
      plugin={plugin}
      {...own}
      takesFocus={takesFocus}
      permissionsChanged="Its declared permissions changed."
      source={
        <Text size="sm" tone="muted">
          Installed from {externalSourceText(source)}
        </Text>
      }
      // Once trusted, a plugin is uninstalled from its line.
      action={state === "new" && <UninstallButton id={id} name={name} />}
      below={<UninstallFailure id={id} name={name} />}
    />
  )
}

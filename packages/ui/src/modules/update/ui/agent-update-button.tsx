import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { PreviewCard } from "@base-ui/react/preview-card"
import { Icon } from "@ivin/kit"
import { useContext } from "react"
import { runCommand } from "../../command/atoms/run-command.ts"
import { harnessVersionsAtom } from "../../server/atoms/harness-versions.ts"
import { HARNESSES } from "../../session/rules/harnesses.ts"
import { settingsSectionAtom } from "../../setting/atoms/settings-page.ts"

// Drawn as ivin's own update button, whose styles it takes, when ivin itself has no update to show.
export function AgentUpdateButton() {
  const registry = useContext(RegistryContext)
  const versions = useAtomValue(harnessVersionsAtom).filter(({ available }) => available !== null)
  if (versions.length === 0) return null
  const open = () => {
    registry.set(settingsSectionAtom, "harnesses")
    void runCommand(registry, "settings.open")
  }
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        delay={300}
        render={
          <button
            type="button"
            className="iv-button iv-button--icon iv-button--ghost iv-button--sm iv-update-button"
            data-kind="ready"
            aria-label="Agent updates available"
            onClick={open}
          />
        }
      >
        <Icon name="download" size={14} />
        <span className="iv-update-button__dot" aria-hidden="true" />
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner side="top" align="start" sideOffset={6} collisionPadding={8}>
          <PreviewCard.Popup className="iv-update-card">
            {versions.map(({ harness, installed, available }) => (
              <p key={harness} className="iv-update-card__title">
                {HARNESSES[harness].name} {available} is available ({installed} installed).
              </p>
            ))}
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  )
}

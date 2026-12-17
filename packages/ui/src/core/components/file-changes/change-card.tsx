import { PreviewCard } from "@base-ui/react/preview-card"
import { useAtomValue } from "@effect/atom-react"
import type { ChangeChipProps, ChangeHunks, DiffHunks } from "@ivin/plugin-api/ui"
import { useEffect, useState } from "react"
import { fileName } from "../../../modules/file/rules/file-name.ts"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { ErrorMessage } from "../error-message/error-message.tsx"
import { Icon } from "../icon/icon.tsx"
import { Text } from "../text/text.tsx"
import { DiffText } from "./diff-text.tsx"
import { LineCounts } from "./line-counts.tsx"
import "./file-changes.css"

type HunkState =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "ready"; readonly hunks: DiffHunks }

function Hunks({ hunks }: { hunks: ChangeHunks }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<HunkState>(() =>
    typeof hunks === "function" ? { kind: "loading" } : { kind: "ready", hunks },
  )
  useEffect(() => {
    if (typeof hunks !== "function") {
      setState({ kind: "ready", hunks })
      return
    }
    let live = true
    setState({ kind: "loading" })
    Promise.resolve()
      .then(() => hunks())
      .then(
        (resolved) => live && setState({ kind: "ready", hunks: resolved }),
        (error: unknown) =>
          live &&
          setState({
            kind: "failed",
            message:
              error instanceof Error && error.message !== ""
                ? error.message
                : "The diff could not be loaded. Retry.",
          }),
      )
    return () => {
      live = false
    }
  }, [hunks, attempt])
  if (state.kind === "loading")
    return (
      <div className="iv-change-card__state">
        <Text size="sm" tone="muted">
          Loading diff…
        </Text>
      </div>
    )
  if (state.kind === "failed")
    return (
      <div className="iv-change-card__state">
        <ErrorMessage message={state.message} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    )
  return <DiffText hunks={state.hunks} />
}

function ChangeCardContent({
  path,
  added,
  removed,
  hunks,
  created,
}: Omit<ChangeChipProps, "sessionId">) {
  const fileIcons = useAtomValue(fileIconsAtom)
  const name = fileName(path)
  return (
    <>
      <div className="iv-change-card__head">
        <span className="iv-change-chip__icon" aria-hidden>
          {fileIconOf(fileIcons, { name, folder: false, open: false }) ?? (
            <Icon name="file" size={14} />
          )}
        </span>
        <span className="iv-change-card__name">{name}</span>
        {created === true && <span className="iv-change-card__new">New file</span>}
        <LineCounts added={added} removed={removed} />
      </div>
      <Hunks hunks={hunks} />
    </>
  )
}

export function ChangeCard(props: Omit<ChangeChipProps, "sessionId">) {
  return (
    <PreviewCard.Portal>
      <PreviewCard.Positioner side="top" align="start" sideOffset={6} collisionPadding={8}>
        <PreviewCard.Popup className="iv-change-card" aria-label="Change preview">
          <ChangeCardContent {...props} />
        </PreviewCard.Popup>
      </PreviewCard.Positioner>
    </PreviewCard.Portal>
  )
}

import paperclip from "@phosphor-icons/core/assets/regular/paperclip.svg?raw"
import trayArrowUp from "@phosphor-icons/core/assets/regular/tray-arrow-up.svg?raw"
import { IconButton } from "../core/components/button/button.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Menu } from "../core/components/menu/menu.tsx"
import { Tooltip } from "../core/components/tooltip/tooltip.tsx"
import { dragSummary } from "./model.ts"
import type { Variant, VariantParts } from "./stage.tsx"

const PLACEHOLDER = "Ask the agent, attach files, /skills, @files"

function Svg({ raw, size = 14 }: { raw: string; size?: number }) {
  return (
    <span
      className="proto-svg"
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: raw }}
    />
  )
}

const insertAt = () => {
  const field = document.querySelector<HTMLElement>(".iv-message-editor__field")
  field?.focus()
  document.execCommand("insertText", false, "@")
}

function PlusButton({ onPick }: VariantParts) {
  return (
    <IconButton
      icon="plus"
      label="Attach files"
      tooltip="Attach files  ⌘U"
      size="sm"
      onClick={onPick}
    />
  )
}

function PlusMenu({ onPick }: VariantParts) {
  return (
    <Menu
      align="start"
      trigger={<IconButton icon="plus" label="Add to the message" size="sm" />}
      items={[
        { label: "Attach files…", icon: "file", hint: "⌘U", onSelect: onPick },
        { label: "Mention a project file", icon: "files", hint: "@", onSelect: insertAt },
      ]}
    />
  )
}

function PanelOverlay({ drag }: VariantParts) {
  return (
    <div className="proto-overlay" aria-hidden="true">
      <div className="proto-overlay__frame">
        <Svg raw={trayArrowUp} size={28} />
        <p className="proto-overlay__title">Drop to attach {dragSummary(drag)}</p>
        <p className="proto-overlay__note">
          Images go to the agent as images; other files as a copy it reads.
        </p>
      </div>
    </div>
  )
}

function AttachChip({ onPick }: VariantParts) {
  return (
    <Tooltip content="Attach files  ⌘U">
      <button
        type="button"
        className="iv-run-options-menu__trigger proto-attach-chip"
        onClick={onPick}
      >
        <Svg raw={paperclip} />
        Attach
      </button>
    </Tooltip>
  )
}

function DropSheet({ drag }: VariantParts) {
  if (!drag.active) return null
  return (
    <div className="proto-drop-sheet" role="status">
      <Svg raw={trayArrowUp} />
      <span className="proto-drop-sheet__title">Drop to attach {dragSummary(drag)}</span>
    </div>
  )
}

function GhostSheet({ drag }: VariantParts) {
  if (!drag.active) return null
  const kinds = [
    ...Array.from({ length: drag.images }, () => "image" as const),
    ...Array.from({ length: drag.files }, () => "file" as const),
  ]
  return (
    <div className="proto-drop-sheet proto-drop-sheet--ghosts" role="status">
      <span className="proto-drop-sheet__title">Drop to attach</span>
      <div className="proto-ghosts">
        {(kinds.length === 0 ? (["file"] as const) : kinds).map((kind, index) => (
          <span key={index} className="proto-ghost" style={{ animationDelay: `${index * 30}ms` }}>
            <Icon name={kind} size={16} />
          </span>
        ))}
      </div>
    </div>
  )
}

function InFieldZone({ drag }: VariantParts) {
  if (!drag.active) return null
  return (
    <div className="proto-field-zone" role="status">
      <Svg raw={trayArrowUp} />
      Drop to attach {dragSummary(drag)}
    </div>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  {
    name: "Sheet",
    Attach: AttachChip,
    Sheet: DropSheet,
    fieldHighlight: false,
    placeholder: () => PLACEHOLDER,
  },
  {
    name: "Ghosts",
    Attach: AttachChip,
    Sheet: GhostSheet,
    fieldHighlight: false,
    placeholder: () => PLACEHOLDER,
  },
  {
    name: "Inside",
    Attach: AttachChip,
    InField: InFieldZone,
    fieldHighlight: false,
    placeholder: () => PLACEHOLDER,
  },
]

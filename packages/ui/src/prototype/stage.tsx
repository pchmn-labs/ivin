import { type ComponentType, useState } from "react"
import { IconButton } from "../core/components/button/button.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Menu } from "../core/components/menu/menu.tsx"
import "../core/components/block/block.css"
import { useWorktrees } from "./model.ts"

export interface VariantParts {
  readonly model: ReturnType<typeof useWorktrees>
  readonly onClose: () => void
}

export interface Variant {
  readonly name: string
  readonly place: "sidebar" | "main" | "dialog"
  readonly View: ComponentType<VariantParts>
}

const SESSIONS = [
  "Remove merged worktrees after ivin starts",
  "Write a project's sessions a chunk at a time",
  "Show a compaction row while the agent compacts",
  "Sweep GitHub citations once at startup",
]

function ProjectRow({ onWorktrees }: { onWorktrees: () => void }) {
  return (
    <div className="proto-project-row">
      <span className="proto-project">
        <span className="proto-creature" aria-hidden="true" />
        ivin
        <Icon name="chevron-down" size={12} />
      </span>
      <span className="proto-panel-tabs">
        <span data-active>
          <Icon name="chats" size={16} />
        </span>
        <span>
          <Icon name="files" size={16} />
        </span>
        <span>
          <Icon name="diff" size={16} />
        </span>
      </span>
      <Menu
        align="end"
        trigger={<IconButton icon="ellipsis" label="Project actions" size="sm" />}
        items={[
          { label: "Archived sessions", onSelect: () => {} },
          { label: "Worktrees", onSelect: onWorktrees },
          "separator",
          { label: "Change icon", onSelect: () => {} },
          { label: "Close project", onSelect: () => {} },
        ]}
      />
    </div>
  )
}

function Sessions() {
  return (
    <>
      <p className="proto-group">Sessions</p>
      {SESSIONS.map((title, index) => (
        <div key={title} className="proto-session" data-active={index === 0 || undefined}>
          {title}
        </div>
      ))}
    </>
  )
}

function Chat() {
  return (
    <>
      <div className="proto-header">
        <span className="proto-faint">ivin /</span> Remove merged worktrees after ivin starts
      </div>
      <div className="proto-transcript">
        <div className="proto-column">
          <div className="iv-block iv-block--bubble iv-block--pad-3 proto-bubble">
            Implement #730: clean merged worktrees in the background after ivin starts.
          </div>
          <p className="proto-answer">
            The sweep now runs from a forked fiber once the window is shown, then every 30 minutes,
            under the same semaphore as the tab-close pass. I'm adding the tests for a worktree
            with no commit whose session has no tab.
          </p>
        </div>
      </div>
    </>
  )
}

export function Stage({ variant }: { variant: Variant }) {
  const model = useWorktrees()
  const [open, setOpen] = useState(true)
  const parts = { model, onClose: () => setOpen(false) }
  const { View, place } = variant
  const reopen = () => {
    model.reset()
    setOpen(true)
  }
  return (
    <div className="proto-window">
      <aside className="proto-sidebar">
        <div className="proto-topbar">
          <span className="proto-lights">
            <i />
            <i />
            <i />
          </span>
        </div>
        {open && place === "sidebar" ? (
          <View {...parts} />
        ) : (
          <>
            <ProjectRow onWorktrees={reopen} />
            <Sessions />
          </>
        )}
      </aside>
      <main className="proto-main">
        <div className="proto-dragbar" />
        {open && place === "main" ? <View {...parts} /> : <Chat />}
      </main>
      {open && place === "dialog" && <View {...parts} />}
    </div>
  )
}

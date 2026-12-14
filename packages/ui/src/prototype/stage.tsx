import { type ComponentType, useRef } from "react"
import { IconButton } from "../core/components/button/button.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { byteSize } from "../shared/rules/byte-size.ts"
import { AttachedFileTile } from "../modules/transcript/ui/attached-file.tsx"
import "../core/components/block/block.css"
import "../modules/session/ui/session-view.css"
import "../modules/session/ui/composer-frame.css"
import "../modules/session/ui/message-field.css"
import "../modules/session/ui/message-editor.css"
import "../modules/session/ui/draft-images.css"
import "../modules/session/ui/run-options-menu.css"
import "../modules/transcript/ui/pasted-text.css"
import { type DraftItem, type DragState, useDraft, useDrag } from "./model.ts"

export interface VariantParts {
  readonly drag: DragState
  readonly onPick: () => void
}

export interface Variant {
  readonly name: string
  // Drawn at the start of the composer's footer.
  readonly Attach: ComponentType<VariantParts>
  // Over the whole session panel, while files are dragged over it.
  readonly PanelLayer?: ComponentType<VariantParts>
  // Docked on the composer's top edge.
  readonly Sheet?: ComponentType<VariantParts>
  // Inside the field, where the tiles go.
  readonly InField?: ComponentType<VariantParts>
  // The composer's own dashed border while files are dragged over the panel.
  readonly fieldHighlight: boolean
  readonly placeholder: (drag: DragState) => string
}

const SESSIONS = [
  "Attach any file to a message",
  "Fix the flaky command palette test",
  "Stop the turn the user saw running",
  "Notify once per version",
]

function DraftTile({ item, onRemove }: { item: DraftItem; onRemove: () => void }) {
  return (
    <div className="iv-draft-images__item">
      {item.image ? (
        <div className="iv-paste-tile proto-image-tile" role="img" aria-label={item.name}>
          <span className="iv-paste-tile__label">#1</span>
        </div>
      ) : (
        <AttachedFileTile
          file={{ path: `/files/s1/a/${item.name}`, bytes: item.bytes }}
          onOpen={() => {}}
        />
      )}
      <button
        type="button"
        className="iv-draft-images__remove"
        aria-label={`Remove ${item.name}`}
        onClick={onRemove}
      >
        <Icon name="x" size={12} />
      </button>
    </div>
  )
}

export function Stage({ variant }: { variant: Variant }) {
  const panel = useRef<HTMLDivElement>(null)
  const draft = useDraft()
  const drag = useDrag(panel, draft.add)
  const parts = { drag, onPick: draft.pick }
  const { Attach, PanelLayer, Sheet, InField } = variant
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
        <p className="proto-group">ivin</p>
        {SESSIONS.map((title, index) => (
          <div key={title} className="proto-session" data-active={index === 0 || undefined}>
            {title}
          </div>
        ))}
      </aside>
      <main className="proto-main">
        <div className="proto-dragbar" />
        <div ref={panel} className="iv-session-view proto-panel">
          <div className="iv-session-view__transcript proto-transcript">
            <div className="proto-column">
              <div className="iv-block iv-block--bubble iv-block--pad-3 proto-bubble">
                Tom can't drop anything but images in the composer. Can you check what monocode and
                t3code do?
              </div>
              <p className="proto-answer">
                Both turn a dropped file into an attachment and send the agent its path on disk.
                Monocode points at the original file; t3code copies it first, as ivin does for
                images.
              </p>
              <div className="iv-block iv-block--bubble iv-block--pad-3 proto-bubble">
                Here's the crash log from this morning, what broke?
                <div className="iv-message-pastes">
                  <AttachedFileTile
                    file={{ path: "/files/s1/b/crash-2026-12-14.log", bytes: 86_000 }}
                    onOpen={() => {}}
                  />
                </div>
              </div>
              <p className="proto-answer">
                The server ran out of file handles while watching the worktree: the log shows{" "}
                <code>EMFILE</code> right after 2,048 watchers.
              </p>
            </div>
          </div>
          <div className="iv-session-view__dock">
            <div className="iv-composer">
              {Sheet && <Sheet {...parts} />}
              <div
                className="iv-message-field"
                data-dragging={(variant.fieldHighlight && drag.active) || undefined}
                data-sheet={(Sheet && drag.active) || undefined}
              >
                {InField && <InField {...parts} />}
                {draft.items.length > 0 && (
                  <div className="iv-draft-images">
                    {draft.items.map((item) => (
                      <DraftTile key={item.id} item={item} onRemove={() => draft.remove(item.id)} />
                    ))}
                  </div>
                )}
                <div className="iv-message-editor">
                  <span className="iv-message-editor__placeholder" aria-hidden="true">
                    {variant.placeholder(drag)}
                  </span>
                  <div
                    className="iv-message-editor__field"
                    contentEditable
                    suppressContentEditableWarning
                    role="textbox"
                    aria-label="Message"
                  />
                </div>
                <div className="proto-footer">
                  <div className="proto-footer-start">
                    <Attach {...parts} />
                    <button type="button" className="iv-run-options-menu__trigger">
                      <span className="iv-run-options-menu__part">
                        <span className="iv-run-options-menu__value">Opus 5.5</span>
                      </span>
                      <span className="iv-run-options-menu__part">
                        <span className="iv-run-options-menu__sep">·</span>
                        <span className="iv-run-options-menu__value">High</span>
                      </span>
                      <span className="iv-run-options-menu__part">
                        <span className="iv-run-options-menu__sep">·</span>
                        <span className="iv-run-options-menu__value">Ask</span>
                      </span>
                      <Icon name="chevron-down" size={12} />
                    </button>
                  </div>
                  <IconButton icon="send" label="Send" variant="primary" disabled />
                </div>
              </div>
              <div className="iv-composer__statusline">
                <span className="proto-location">
                  <Icon name="git-branch" size={12} /> feat/703-attach-files
                </span>
                <span className="proto-hint">
                  {draft.items.length > 0 &&
                    `${draft.items.length} attached · ${byteSize(draft.items.reduce((sum, item) => sum + item.bytes, 0))}`}
                </span>
              </div>
            </div>
          </div>
          {PanelLayer && drag.active && <PanelLayer {...parts} />}
        </div>
      </main>
    </div>
  )
}

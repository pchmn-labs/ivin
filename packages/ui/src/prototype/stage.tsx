import keyboard from "@phosphor-icons/core/assets/regular/keyboard.svg?raw"
import { useEffect, useState, type ComponentType } from "react"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { Icon, type IconName } from "../core/components/icon/icon.tsx"
import { ListRow } from "../core/components/list-row/list-row.tsx"
import { SearchField } from "../core/components/search-field/search-field.tsx"
import { Text } from "../core/components/text/text.tsx"
import "../modules/setting/ui/settings-nav.css"
import "../modules/setting/ui/settings-page.css"
import { useKeybindingsModel, type KeybindingsModel } from "./model.ts"

export interface BodyProps {
  readonly model: KeybindingsModel
  readonly query: string
}

export interface Variant {
  readonly name: string
  readonly Body: ComponentType<BodyProps>
}

const APP: ReadonlyArray<readonly [string, IconName | "keyboard"]> = [
  ["Sessions", "chats"],
  ["Appearance", "palette"],
  ["Files", "files"],
  ["Views", "layout"],
  ["Keybindings", "keyboard"],
  ["Storage", "hard-drives"],
  ["Updates", "restore"],
  ["Command line", "terminal"],
]
const PLUGINS: ReadonlyArray<readonly [string, IconName]> = [
  ["Installed", "puzzle-piece"],
  ["Trust", "shield-check"],
  ["GitHub", "github"],
  ["Browser", "globe"],
]

const KeyboardIcon = () => (
  <span className="proto-svg" dangerouslySetInnerHTML={{ __html: keyboard }} aria-hidden="true" />
)

// Recording owns the keyboard: the window's keyboard handler and the picker never see the key.
export function useRecorder(
  active: boolean,
  onKey: (key: KeyboardEvent) => void,
  onCancel: () => void,
) {
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.key === "Escape") onCancel()
      else onKey(event)
    }
    window.addEventListener("keydown", onKeyDown, { capture: true })
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true })
  })
}

export function Stage({ variant }: { variant: Variant }) {
  const model = useKeybindingsModel()
  const [query, setQuery] = useState("")
  const Body = variant.Body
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
        <div className="iv-settings-nav">
          <div className="iv-settings-nav__head">
            <IconButton icon="arrow-left" label="Back to sessions" size="sm" />
            <h1 className="iv-settings-nav__title">Settings</h1>
          </div>
          <div className="iv-settings-nav__list">
            {(
              [
                ["App", APP],
                ["Plugins", PLUGINS],
              ] as const
            ).map(([group, sections]) => (
              <div key={group}>
                <p className="iv-settings-nav__group">{group}</p>
                <ul className="iv-settings-nav__group-list">
                  {sections.map(([title, icon]) => (
                    <li key={title}>
                      <ListRow
                        leading={
                          icon === "keyboard" ? <KeyboardIcon /> : <Icon name={icon} size={14} />
                        }
                        title={title}
                        selected={title === "Keybindings"}
                        onSelect={() => {}}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="iv-settings-nav__foot">
            <ListRow
              leading={<Icon name="brackets-curly" size={14} />}
              title="Open settings.json"
              onSelect={() => {}}
            />
            <div className="iv-settings-nav__version">
              <Text size="xs" tone="faint">
                ivin 0.9.2
              </Text>
            </div>
          </div>
        </div>
      </aside>
      <main className="proto-main">
        <div className="proto-dragbar" />
        <div className="iv-settings-page">
          <section className="iv-settings-page__column">
            <h2 className="iv-settings-page__title">Keybindings</h2>
            <Text tone="muted">
              The keys that run each command. A change is saved to keybindings.json.
            </Text>
            <div className="proto-toolbar">
              <div className="proto-toolbar-search">
                <SearchField
                  label="Search keybindings"
                  placeholder="Search by command or key"
                  value={query}
                  onChange={setQuery}
                />
              </div>
              <Button size="sm" icon="brackets-curly">
                Open keybindings.json
              </Button>
            </div>
            <Body model={model} query={query} />
          </section>
        </div>
      </main>
    </div>
  )
}
